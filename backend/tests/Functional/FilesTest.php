<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use Aws\S3\S3Client;
use Doctrine\DBAL\Connection;
use Symfony\Bundle\FrameworkBundle\Test\WebTestCase;
use Symfony\Component\HttpFoundation\File\UploadedFile;
use Symfony\Component\Console\Tester\CommandTester;
use Symfony\Bundle\FrameworkBundle\Console\Application;
use Symfony\Bundle\FrameworkBundle\KernelBrowser;

final class FilesTest extends WebTestCase
{
    private KernelBrowser $client;
    private S3Client $s3;
    private array $temporaryFiles = [];
    private array $objectKeys = [];
    private array $headers;

    protected function setUp(): void
    {
        $this->client = self::createClient();
        $database = self::getContainer()->get(Connection::class);
        self::assertStringEndsWith('_test', $database->getDatabase());
        $database->executeStatement('DELETE FROM stored_file');
        $database->executeStatement('DELETE FROM app_user');
        self::getContainer()->get('cache.rate_limiter')->clear();
        $this->s3 = new S3Client([
            'version' => 'latest', 'region' => 'us-east-1',
            'endpoint' => $_ENV['S3_ENDPOINT'] ?? getenv('S3_ENDPOINT'),
            'use_path_style_endpoint' => true,
            'credentials' => [
                'key' => $_ENV['S3_ACCESS_KEY'] ?? getenv('S3_ACCESS_KEY'),
                'secret' => $_ENV['S3_SECRET_KEY'] ?? getenv('S3_SECRET_KEY'),
            ],
        ]);
        if (!$this->s3->doesBucketExistV2('datashare-tests')) {
            $this->s3->createBucket(['Bucket' => 'datashare-tests']);
        }
        $this->headers = $this->account('owner@example.test');
    }

    protected function tearDown(): void
    {
        try {
            foreach ($this->objectKeys as $key) {
                $this->s3->deleteObject(['Bucket' => 'datashare-tests', 'Key' => $key]);
            }
            foreach ($this->temporaryFiles as $path) {
                if (is_file($path)) unlink($path);
            }
            $database = self::getContainer()->get(Connection::class);
            self::assertStringEndsWith('_test', $database->getDatabase());
            $database->executeStatement('DELETE FROM stored_file');
            $database->executeStatement('DELETE FROM app_user');
        } finally {
            parent::tearDown();
        }
    }

    private function account(string $email): array
    {
        $data = ['email' => $email, 'password' => 'Functional-Test-2026'];
        $this->client->jsonRequest('POST', '/api/auth/register', $data);
        self::assertResponseStatusCodeSame(201);
        $this->client->jsonRequest('POST', '/api/auth/login', $data);
        self::assertResponseIsSuccessful();
        return ['HTTP_AUTHORIZATION' => 'Bearer '.$this->json()['accessToken']];
    }

    private function json(): array
    {
        return json_decode($this->client->getResponse()->getContent(), true, flags: JSON_THROW_ON_ERROR);
    }

    private function upload(string $name = 'document.txt', string $content = 'Contenu de test', string $days = '1'): array
    {
        $path = tempnam(sys_get_temp_dir(), 'datashare-test-');
        $this->temporaryFiles[] = $path;
        file_put_contents($path, $content);
        $this->client->request('POST', '/api/files', ['expiresInDays' => $days], [
            'file' => new UploadedFile($path, $name, null, null, true),
        ], $this->headers + ['CONTENT_TYPE' => 'multipart/form-data; boundary=test']);
        $result = $this->json();
        if (isset($result['id'])) $this->objectKeys[] = $result['id'];
        return $result;
    }

    public function testUploadPublicMetadataAndDownload(): void
    {
        $file = $this->upload();
        self::assertResponseStatusCodeSame(201);
        $token = basename($file['shareUrl']);
        self::assertMatchesRegularExpression('/^[A-Za-z0-9_-]{43}$/', $token);
        self::assertSame(strlen('Contenu de test'), $file['sizeBytes']);
        self::assertTrue($this->s3->doesObjectExistV2('datashare-tests', $file['id']));
        $this->client->request('GET', '/api/shares/'.$token);
        self::assertResponseIsSuccessful();
        self::assertSame('document.txt', $this->json()['originalName']);
        self::assertArrayNotHasKey('storage_key', $this->json());
        self::assertArrayNotHasKey('owner_id', $this->json());
        $this->client->request('GET', '/api/shares/'.$token.'/download');
        self::assertResponseIsSuccessful();
        self::assertStringContainsString('attachment', $this->client->getResponse()->headers->get('Content-Disposition'));
        self::assertSame((string) strlen('Contenu de test'), $this->client->getResponse()->headers->get('Content-Length'));
        self::assertSame('Contenu de test', $this->client->getInternalResponse()->getContent());
    }

    public function testUploadValidationAndAuthentication(): void
    {
        $this->client->request('POST', '/api/files');
        self::assertResponseStatusCodeSame(401);
        foreach ([
            ['programme.exe', 'texte', '1'],
            ['page.txt', '<html><body>test</body></html>', '1'],
            ['vide.txt', '', '1'],
            ['document.txt', 'test', '8'],
        ] as [$name, $content, $days]) {
            $this->upload($name, $content, $days);
            self::assertResponseStatusCodeSame(422);
        }
        $this->client->jsonRequest('POST', '/api/files', [], $this->headers);
        self::assertResponseStatusCodeSame(415);
        self::assertSame(0, (int) self::getContainer()->get(Connection::class)->fetchOne('SELECT COUNT(*) FROM stored_file'));
    }

    public function testMissingStorageContentReturnsAnExplicitError(): void
    {
        $file = $this->upload();
        self::assertResponseStatusCodeSame(201);
        $this->s3->deleteObject(['Bucket' => 'datashare-tests', 'Key' => $file['id']]);
        $this->client->request('GET', '/api/shares/'.basename($file['shareUrl']).'/download');
        self::assertResponseStatusCodeSame(404);
        self::assertSame('Le contenu de ce fichier est indisponible.', $this->json()['detail']);
    }

    public function testSwaggerDocumentsTheRequiredRouteParameters(): void
    {
        $this->client->request('GET', '/api/docs.jsonopenapi');
        self::assertResponseIsSuccessful();
        $paths = $this->json()['paths'];
        self::assertSame('token', $paths['/api/shares/{token}/download']['get']['parameters'][0]['name']);
        self::assertTrue($paths['/api/shares/{token}/download']['get']['parameters'][0]['required']);
        self::assertSame('id', $paths['/api/files/{id}']['delete']['parameters'][0]['name']);
        self::assertArrayHasKey('patch', $paths['/api/files/{id}/expiration']);
    }

    public function testOwnerIsolationAndDeletion(): void
    {
        $file = $this->upload();
        self::assertResponseStatusCodeSame(201);
        $other = $this->account('other@example.test');
        $this->client->request('GET', '/api/files', server: $other);
        self::assertSame([], $this->json());
        $this->client->request('DELETE', '/api/files/'.$file['id'], server: $other);
        self::assertResponseStatusCodeSame(404);
        self::assertTrue($this->s3->doesObjectExistV2('datashare-tests', $file['id']));
        $this->client->request('DELETE', '/api/files/'.$file['id'], server: $this->headers);
        self::assertResponseStatusCodeSame(204);
        self::assertFalse($this->s3->doesObjectExistV2('datashare-tests', $file['id']));
        $this->client->request('GET', '/api/shares/'.basename($file['shareUrl']));
        self::assertResponseStatusCodeSame(404);
    }

    public function testExtensionLimitsAndOwnership(): void
    {
        $file = $this->upload();
        $path = '/api/files/'.$file['id'].'/expiration';
        $other = $this->account('other@example.test');
        $this->client->jsonRequest('PATCH', $path, ['extendByDays' => 1], $other);
        self::assertResponseStatusCodeSame(404);
        foreach ([0, -1, 7, '1', 1.5] as $days) {
            $this->client->jsonRequest('PATCH', $path, ['extendByDays' => $days], $this->headers);
            self::assertResponseStatusCodeSame(422);
        }
        $this->client->jsonRequest('PATCH', $path, ['extendByDays' => 6], $this->headers);
        self::assertResponseIsSuccessful();
        self::assertSame(
            (new \DateTimeImmutable($file['expiresAt']))->modify('+6 days')->format(DATE_ATOM),
            $this->json()['expiresAt'],
        );
        $this->client->jsonRequest('PATCH', $path, ['extendByDays' => 1], $this->headers);
        self::assertResponseStatusCodeSame(422);
    }

    public function testPurgeKeepsHistoryAndCannotReviveExpiredFile(): void
    {
        $file = $this->upload();
        $database = self::getContainer()->get(Connection::class);
        $database->executeStatement("UPDATE stored_file SET expires_at = CURRENT_TIMESTAMP - INTERVAL '1 minute' WHERE id = ?", [$file['id']]);
        $token = basename($file['shareUrl']);
        foreach (['', '/download'] as $suffix) {
            $this->client->request('GET', '/api/shares/'.$token.$suffix);
            self::assertResponseStatusCodeSame(410);
        }
        $this->client->jsonRequest('PATCH', '/api/files/'.$file['id'].'/expiration', ['extendByDays' => 1], $this->headers);
        self::assertResponseStatusCodeSame(410);
        $tester = new CommandTester((new Application(self::$kernel))->find('app:files:purge-expired'));
        $tester->execute([]);
        self::assertSame(0, $tester->getStatusCode());
        self::assertFalse($this->s3->doesObjectExistV2('datashare-tests', $file['id']));
        $tester->execute([]);
        self::assertSame(0, $tester->getStatusCode());
        $this->client->request('GET', '/api/files', server: $this->headers);
        self::assertCount(1, $this->json());
        self::assertTrue($this->json()[0]['contentDeleted']);
        self::assertSame($file['id'], $this->json()[0]['id']);
        $this->client->request('DELETE', '/api/files/'.$file['id'], server: $this->headers);
        self::assertResponseStatusCodeSame(409);
    }
}
