<?php

declare(strict_types=1);

namespace App\Command;

use App\Service\FileStorage;
use Aws\Exception\AwsException;
use Doctrine\DBAL\Connection;
use Psr\Log\LoggerInterface;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Input\InputInterface;
use Symfony\Component\Console\Output\OutputInterface;

#[AsCommand(name: 'app:files:purge-expired', description: 'Supprime le contenu expiré et conserve son historique')]
final class PurgeExpiredFilesCommand extends Command
{
    public function __construct(
        private Connection $database,
        private FileStorage $storage,
        private LoggerInterface $logger,
    ) {
        parent::__construct();
    }

    protected function execute(InputInterface $input, OutputInterface $output): int
    {
        $files = $this->database->fetchAllAssociative(
            'SELECT id FROM stored_file WHERE expires_at <= CURRENT_TIMESTAMP AND content_deleted_at IS NULL ORDER BY expires_at LIMIT 1000'
        );
        $deleted = 0;
        foreach ($files as $file) {
            try {
                $deleted += $this->database->transactional(function (Connection $connection) use ($file): int {
                    $current = $connection->fetchAssociative(
                        'SELECT storage_key FROM stored_file WHERE id = ? AND expires_at <= CURRENT_TIMESTAMP AND content_deleted_at IS NULL FOR UPDATE',
                        [$file['id']],
                    );
                    if (!$current) return 0;
                    $this->storage->delete($current['storage_key']);
                    return $connection->executeStatement(
                        'UPDATE stored_file SET content_deleted_at = CURRENT_TIMESTAMP WHERE id = ?',
                        [$file['id']],
                    );
                });
            } catch (AwsException $exception) {
                $this->logger->error('Expired file cleanup failed', ['id' => $file['id'], 'exception' => $exception]);
                continue;
            }
        }

        $output->writeln(sprintf('%d fichier(s) expiré(s) supprimé(s).', $deleted));

        return $deleted === count($files) ? self::SUCCESS : self::FAILURE;
    }
}
