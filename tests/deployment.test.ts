import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';

function repositoryFile(path: string): string {
  return readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
}

describe('production deployment', () => {
  test('runs exactly one Hokm container on the loopback interface', () => {
    const compose = repositoryFile('deploy/compose.yaml');

    expect(compose).toContain('image: ${HOKM_IMAGE:?HOKM_IMAGE must be set}');
    expect(compose).toContain('127.0.0.1:3001:3001');
    expect(compose).toContain('PUBLIC_ORIGIN: https://hokm.amintronics.uk');
    expect(compose).toContain('restart: unless-stopped');
    expect(compose).not.toMatch(/replicas\s*:/);
  });

  test('proxies only the Hokm subdomain through the bundled Caddy service', () => {
    const compose = repositoryFile('deploy/compose.yaml');
    const caddy = repositoryFile('deploy/Caddyfile');

    expect(compose).toContain('image: caddy:2.10.2-alpine');
    expect(compose).toContain('"80:80"');
    expect(compose).toContain('"443:443"');
    expect(compose).not.toContain('traefik.');
    expect(caddy).toMatch(/^hokm\.amintronics\.uk\s*\{/m);
    expect(caddy).toContain('reverse_proxy hokm:3001');
    expect(caddy).not.toMatch(/^amintronics\.uk\s*\{/m);
  });

  test('deploys an immutable image and rolls back an unhealthy replacement', () => {
    const script = repositoryFile('deploy/deploy.sh');

    expect(script).toContain('docker inspect --format');
    expect(script).toContain('config --quiet');
    expect(script).toContain('compose -f "$candidate_compose" pull');
    expect(script).toContain('caddy validate');
    expect(script).toContain('--config /etc/caddy/Caddyfile --adapter caddyfile');
    expect(script).toContain('if ! timeout 120 docker compose up -d --remove-orphans --force-recreate; then');
    expect(script).toContain('--connect-timeout 3 --max-time 5');
    expect(script).toContain('Public health check failed');
    expect(script).toContain('while [ "$public_attempts" -lt 30 ]');
    expect(script).toContain('Rolling back to');
    expect(script).toContain('exit 1');
  });

  test('verifies, publishes, and serializes production deployments', () => {
    const workflow = repositoryFile('.github/workflows/deploy.yml');

    expect(workflow).toMatch(/push:\s*\n\s+branches:\s*\[main\]/);
    expect(workflow).toContain('workflow_dispatch:');
    expect(workflow).toContain('contents: read');
    expect(workflow).toContain('packages: write');
    expect(workflow).toContain('packages: read');
    expect(workflow).toContain('pnpm test');
    expect(workflow).toContain('pnpm typecheck');
    expect(workflow).toContain('pnpm build');
    expect(workflow).toContain('sh deploy/test-deploy.sh');
    expect(workflow).toContain('docker/setup-qemu-action@c7c53464625b32c7a7e944ae62b3e17d2b600130');
    expect(workflow).toContain('platforms: linux/amd64,linux/arm64');
    expect(workflow).toContain('image="ghcr.io/${GITHUB_REPOSITORY,,}:$GITHUB_SHA"');
    expect(workflow).toContain('image: ${{ steps.image.outputs.image }}');
    expect(workflow).toContain('tags: ${{ steps.image.outputs.image }}');
    expect(workflow.match(/IMAGE: \$\{\{ needs\.verify-and-publish\.outputs\.image \}\}/g)).toHaveLength(2);
    expect(workflow).toContain('environment: production');
    expect(workflow).toContain('group: production');
    expect(workflow).toContain('timeout-minutes: 15');
    expect(workflow).toContain('VPS_KNOWN_HOSTS');
    expect(workflow).not.toContain('ssh-keyscan');
    expect(workflow).not.toContain('StrictHostKeyChecking=no');
    expect(workflow).toContain('StrictHostKeyChecking=yes');
    expect(workflow).toContain('needs: [verify-and-publish, deploy-production]');
    expect(workflow).toContain('docker buildx imagetools create --tag "${IMAGE%:*}:main" "$IMAGE"');
    expect(workflow).not.toMatch(/ghcr\.io\/(?:streethello|amtronics)\//);
    expect(workflow).toContain('/opt/hokm/compose.yaml.next');
  });
});
