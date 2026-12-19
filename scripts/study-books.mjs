import { createServer } from 'vite';
import { writeFile } from 'node:fs/promises';

// Shared books are bundled in the app and have no catalog_books row on the server.
const server = await createServer({server:{middlewareMode:true, hmr:false}, appType:'custom'});
try {
  const { CATALOG_SEED, catalogBookId } = await server.ssrLoadModule('/src/data/catalogBooks.ts');
  const index = Object.fromEntries(CATALOG_SEED.map(({ title, publisher, edition, totalPages, exam, subjectSlug }) =>
    [catalogBookId(title, publisher, edition), { title, publisher, totalPages, exam, subjectSlug }]));
  await writeFile('api/src/study-books.json', JSON.stringify(index, null, 2) + '\n');
} finally {
  await server.close();
}
