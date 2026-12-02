import { cp, readdir } from 'node:fs/promises';
import { defineConfig } from 'vite';

export default defineConfig({
    base: './',
    build: {
        rollupOptions: {
            input: ['index.html', ...(await readdir('pages'))
                .filter(file => file.endsWith('.html')).map(file => 'pages/' + file)]
        }
    },
    plugins: [{
        name: 'copy-demo-assets',
        async closeBundle() {
            await Promise.all(['script', 'css'].map(directory =>
                cp(directory, 'dist/' + directory, { recursive: true })
            ));
        }
    }]
});
