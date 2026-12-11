<?php

declare(strict_types=1);

namespace App\Controller;

use App\Entity\User;
use App\Http\ProblemResponse;
use App\Service\FileStorage;
use Aws\Exception\AwsException;
use Doctrine\DBAL\Connection;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Security\Http\Attribute\CurrentUser;

final class FileDeleteController
{
    #[Route('/api/files/{id}', methods: ['DELETE'], requirements: ['id' => '[0-9a-f-]{36}'])]
    public function delete(string $id, #[CurrentUser] User $user, Connection $database, FileStorage $storage): Response
    {
        $file = $database->fetchAssociative(
            'SELECT storage_key, expires_at FROM stored_file WHERE id = ? AND owner_id = ?',
            [$id, $user->getId()->toRfc4122()],
        );
        if (!$file) return new ProblemResponse(404, 'Ce fichier est introuvable.');
        if (new \DateTimeImmutable($file['expires_at']) <= new \DateTimeImmutable()) {
            return new ProblemResponse(409, 'Les informations d’un fichier expiré sont conservées dans l’historique.');
        }
        try {
            $storage->delete($file['storage_key']);
        } catch (AwsException) {
            return new ProblemResponse(503, 'La suppression a échoué. Réessayez dans quelques instants.');
        }
        $database->executeStatement('DELETE FROM stored_file WHERE id = ? AND owner_id = ?', [$id, $user->getId()->toRfc4122()]);
        return new Response(status: 204);
    }
}
