import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { getRandomPort, waitFor } from '@rstackjs/test-utils';
import { BUILD_END_LOG, test } from '#test-helpers';

test('should restart doc dev server when Rstack config changes', async ({
  execCliAsync,
  logHelper,
}) => {
  const configFile = path.join(
    import.meta.dirname,
    'test-temp-rstack.config.ts',
  );
  const userWatchFile = path.join(
    import.meta.dirname,
    'test-temp-user-watch.txt',
  );

  const writeConfig = (title: string) =>
    writeFile(
      configFile,
      `import { define } from 'rstack';

define.doc({
  root: 'docs',
  title: '${title}',
  builderConfig: {
    // Avoid disk cache contention between dev server processes in this fixture.
    performance: { buildCache: false },
    dev: {
      watchFiles: {
        paths: ${JSON.stringify(userWatchFile)},
        type: 'restart',
      },
    },
  },
});
`,
    );

  await writeFile(userWatchFile, 'initial\n');
  await writeConfig('before config change');

  execCliAsync(
    `doc --config test-temp-rstack.config.ts --port ${await getRandomPort()}`,
  );
  await logHelper.expectLog(BUILD_END_LOG);
  // The build log can arrive before the restart watcher finishes its initial scan.
  await waitFor(100);
  logHelper.clearLogs();

  await writeConfig('after config change');

  await logHelper.expectLog(
    'restarting server as test-temp-rstack.config.ts changed',
  );
  await logHelper.expectLog(BUILD_END_LOG);
  await waitFor(100);
  logHelper.clearLogs();

  await writeFile(userWatchFile, 'changed\n');

  await logHelper.expectLog(
    'restarting server as test-temp-user-watch.txt changed',
  );
  await logHelper.expectLog(BUILD_END_LOG);
});

test('should restart doc dev server when an imported config file changes', async ({
  execCliAsync,
  logHelper,
}) => {
  const configFile = path.join(
    import.meta.dirname,
    'test-temp-import.config.ts',
  );
  const importedFile = path.join(import.meta.dirname, 'test-temp-imported.ts');

  await writeFile(
    importedFile,
    "export const title = 'before import change';\n",
  );
  await writeFile(
    configFile,
    `import { define } from 'rstack';
import { title } from './test-temp-imported.ts';

define.doc({
  root: 'docs',
  title,
  builderConfig: {
    performance: { buildCache: false },
  },
});
`,
  );

  execCliAsync(
    `doc --config test-temp-import.config.ts --port ${await getRandomPort()}`,
  );
  await logHelper.expectLog(BUILD_END_LOG);
  await waitFor(100);
  logHelper.clearLogs();

  await writeFile(
    importedFile,
    "export const title = 'after import change';\n",
  );

  await logHelper.expectLog(
    'restarting server as test-temp-imported.ts changed',
  );
  await logHelper.expectLog(BUILD_END_LOG);
});

test('should restart doc dev server when an imported shared config changes', async ({
  execCliAsync,
  logHelper,
  expect,
}) => {
  const configFile = path.join(
    import.meta.dirname,
    'test-temp-shared.config.ts',
  );
  const importedFile = path.join(import.meta.dirname, 'test-temp-shared.ts');
  const port = await getRandomPort();
  const url = `http://localhost:${port}`;

  await writeFile(
    importedFile,
    `export const sharedConfig = {
  doc: { title: 'before import change' },
};
`,
  );
  await writeFile(
    configFile,
    `import { define } from 'rstack';
import { sharedConfig } from './test-temp-shared.ts';

define.extends([sharedConfig]);
define.doc({
  root: 'docs',
  builderConfig: {
    performance: { buildCache: false },
  },
});
`,
  );

  execCliAsync(`doc --config test-temp-shared.config.ts --port ${port}`);
  await logHelper.expectLog(BUILD_END_LOG);
  const initialResponse = await fetch(url);
  expect(await initialResponse.text()).toContain(
    '<title>before import change</title>',
  );
  await waitFor(100);
  logHelper.clearLogs();

  await writeFile(
    importedFile,
    `export const sharedConfig = {
  doc: { title: 'after import change' },
};
`,
  );

  await logHelper.expectLog('restarting server as test-temp-shared.ts changed');
  await logHelper.expectLog(BUILD_END_LOG);
  const updatedResponse = await fetch(url);
  expect(await updatedResponse.text()).toContain(
    '<title>after import change</title>',
  );
});
