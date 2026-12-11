<?php

declare(strict_types=1);

namespace App\Controller;

use App\Entity\User;
use App\Http\ProblemResponse;
use Doctrine\DBAL\Connection;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Security\Http\Attribute\CurrentUser;

final class FileExpiryController
{
    #[Route('/api/files/{id}/expiration', methods: ['PATCH'], requirements: ['id' => '[0-9a-f-]{36}'])]
    public function update(string $id, Request $request, #[CurrentUser] User $user, Connection $database): JsonResponse
    {
        if ($request->getContentTypeFormat() !== 'json') return new ProblemResponse(415, 'Envoyez une requête JSON.');
        $days = $request->toArray()['extendByDays'] ?? null;
        if (!is_int($days) || $days < 1 || $days > 7) {
            return new ProblemResponse(422, 'La prolongation doit être un entier de 1 à 7 jours.');
        }
        return $database->transactional(function (Connection $connection) use ($id, $user, $days): JsonResponse {
            $file = $connection->fetchAssociative('SELECT created_at, expires_at FROM stored_file WHERE id = ? AND owner_id = ? FOR UPDATE', [$id, $user->getId()->toRfc4122()]);
            if (!$file) return new ProblemResponse(404, 'Ce fichier est introuvable.');
            $now = new \DateTimeImmutable();
            if (new \DateTimeImmutable($file['expires_at']) <= $now) return new ProblemResponse(410, 'Ce fichier a déjà expiré.');
            $expiry = (new \DateTimeImmutable($file['expires_at']))->modify('+'.$days.' days');
            $maximum = (new \DateTimeImmutable($file['created_at']))->modify('+7 days');
            if ($expiry <= $now || $expiry > $maximum) return new ProblemResponse(422, 'Cette prolongation dépasse la limite de sept jours après le dépôt initial.');
            $connection->update('stored_file', ['expires_at' => $expiry->format(DATE_ATOM)], ['id' => $id]);
            return new JsonResponse(['expiresAt' => $expiry->format(DATE_ATOM)]);
        });
    }
}
