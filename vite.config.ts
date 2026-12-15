import { cp, readdir } from 'node:fs/promises';
import { defineConfig } from 'vite';

export default defineConfig({
    base: './',
    build: {
        target: ['es2020', 'safari15', 'chrome90'],
        rollupOptions: {
            input: ['index.html', ...(await readdir('pages'))
                .filter(file => file.endsWith('.html')).map(file => 'pages/' + file)]
        }
    },
    plugins: [{
        name: 'copy-demo-assets',
        // Cambiar la URL cuando cambia un recurso clásico evita mezclar dos entregas.
        transformIndexHtml: {
            order: 'pre',
            async handler(html) {
                const { createHash } = await import('node:crypto');
                const { readFile } = await import('node:fs/promises');
                const refs = html.matchAll(/(?:src|href)="((?:\.\.\/|\.\/)?((?:css|script)\/[\w.-]+\.(?:css|js)))(?:\?[^"]*)?"/g);
                let result = html;
                for (const [attr, url, file] of refs) {
                    if (file === 'script/inicio.js') continue;
                    const hash = createHash('sha256').update(await readFile(file)).digest('hex').slice(0, 12);
                    result = result.replace(attr, attr.split('"')[0] + '"' + url + '?v=' + hash + '"');
                }
                return result;
            }
        },
        async closeBundle() {
            await Promise.all(['script', 'css'].map(directory =>
                cp(directory, 'dist/' + directory, { recursive: true })
            ));
        }
    }]
});
