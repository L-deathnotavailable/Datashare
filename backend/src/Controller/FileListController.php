<?php

declare(strict_types=1);

namespace App\Controller;

use App\Entity\User;
use Doctrine\DBAL\Connection;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Security\Http\Attribute\CurrentUser;

final class FileListController
{
    #[Route('/api/files', name: 'api_files_list', methods: ['GET'])]
    public function list(#[CurrentUser] User $user, Connection $database): JsonResponse
    {
        $files = $database->fetchAllAssociative(
            'SELECT id, original_name, size_bytes, mime_type, created_at, expires_at, share_token, content_deleted_at
             FROM stored_file WHERE owner_id = ? ORDER BY created_at DESC, id DESC',
            [$user->getId()->toRfc4122()],
        );

        return new JsonResponse(array_map(static fn (array $file): array => [
            'id' => $file['id'],
            'originalName' => $file['original_name'],
            'sizeBytes' => (int) $file['size_bytes'],
            'mimeType' => $file['mime_type'],
            'sharePath' => '/s/'.$file['share_token'],
            'contentDeleted' => $file['content_deleted_at'] !== null,
            'createdAt' => (new \DateTimeImmutable($file['created_at']))->format(DATE_ATOM),
            'expiresAt' => (new \DateTimeImmutable($file['expires_at']))->format(DATE_ATOM),
        ], $files));
    }
}
