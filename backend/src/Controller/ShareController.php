<?php

declare(strict_types=1);

namespace App\Controller;

use App\Service\FileStorage;
use Aws\Exception\AwsException;
use Doctrine\DBAL\Connection;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\StreamedResponse;
use Symfony\Component\HttpFoundation\HeaderUtils;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;
use Symfony\Component\HttpKernel\Exception\GoneHttpException;
use Symfony\Component\HttpKernel\Exception\ServiceUnavailableHttpException;
use Symfony\Component\Routing\Attribute\Route;

final class ShareController
{
    private function find(string $token, Connection $database): array
    {
        $file = $database->fetchAssociative('SELECT * FROM stored_file WHERE share_token = ?', [$token]);
        if (!$file) throw new NotFoundHttpException('Ce lien est introuvable.');
        if (new \DateTimeImmutable($file['expires_at']) <= new \DateTimeImmutable()) {
            throw new GoneHttpException('Ce lien a expiré.');
        }
        return $file;
    }

    #[Route('/api/shares/{token}', methods: ['GET'], requirements: ['token' => '[A-Za-z0-9_-]{43}'])]
    public function metadata(string $token, Connection $database): JsonResponse
    {
        $file = $this->find($token, $database);
        return new JsonResponse([
            'originalName' => $file['original_name'],
            'sizeBytes' => (int) $file['size_bytes'],
            'mimeType' => $file['mime_type'],
            'expiresAt' => (new \DateTimeImmutable($file['expires_at']))->format(DATE_ATOM),
        ]);
    }

    #[Route('/api/shares/{token}/download', methods: ['GET'], requirements: ['token' => '[A-Za-z0-9_-]{43}'])]
    public function download(string $token, Connection $database, FileStorage $storage): StreamedResponse
    {
        $file = $this->find($token, $database);
        try {
            $stream = $storage->read($file['storage_key']);
        } catch (AwsException $exception) {
            if ($exception->getStatusCode() === 404) {
                throw new NotFoundHttpException('Le contenu de ce fichier est indisponible.');
            }
            throw new ServiceUnavailableHttpException(30, 'Le stockage est momentanément indisponible.');
        }
        return new StreamedResponse(static function () use ($stream): void {
            try {
                while (!$stream->eof()) {
                    echo $stream->read(65536);
                }
            } finally {
                $stream->close();
            }
        }, 200, [
            'Content-Type' => 'application/octet-stream',
            'Content-Length' => (string) $file['size_bytes'],
            'X-Accel-Buffering' => 'no',
            'Content-Disposition' => HeaderUtils::makeDisposition('attachment', $file['original_name'], 'download'),
        ]);
    }
}
