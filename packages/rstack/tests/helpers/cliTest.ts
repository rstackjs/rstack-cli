import { spawn } from 'node:child_process';
import path from 'node:path';
import {
  type ExtendedLogHelper,
  prepareDist as basePrepareDist,
  proxyConsole,
} from '@rstackjs/test-utils';
import { test as baseTest } from 'rstack/test';
import {
  execCli as baseExecCli,
  type ExecCli,
  RSTACK_BIN_PATH,
} from './cli.ts';

type PrepareDist = (distFolderName?: string) => Promise<string>;

type CliTestFixtures = {
  cwd: string;
  execCli: ExecCli;
  execCliAsync: (command: string) => void;
  logHelper: ExtendedLogHelper;
  prepareDist: PrepareDist;
};

type CliTest = ReturnType<typeof baseTest.extend<CliTestFixtures>>;

function makeBox(title: string) {
  const border = `-------- Logs from: "${title}" --------`;
  return {
    header: `\n${border}\n`,
    footer: `${border}\n`,
  };
}

export const test: CliTest = baseTest.extend<CliTestFixtures>({
  cwd: async ({ expect }, use) => {
    const { testPath } = expect.getState();

    if (!testPath) {
      throw new Error(
        'Unable to resolve current test file path from expect state.',
      );
    }

    await use(path.dirname(testPath));
  },
  prepareDist: async ({ cwd }, use) => {
    const prepareDist: PrepareDist = (distFolderName = 'dist') =>
      basePrepareDist(path.join(cwd, distFolderName));
    await use(prepareDist);
  },
  logHelper: [
    async ({ onTestFailed, task }, use) => {
      const logHelper = proxyConsole();

      onTestFailed(() => {
        if (logHelper.logs.length) {
          const { header, footer } = makeBox(task.name);
          logHelper.restore();
          console.log(header);
          logHelper.printCapturedLogs();
          console.log(footer);
        }
      });

      await use(logHelper);
      logHelper.restore();
    },
    { auto: true },
  ],
  execCli: async ({ cwd, logHelper }, use) => {
    const execCli: ExecCli = (command, options = {}) =>
      baseExecCli(command, { ...options, cwd: options.cwd ?? cwd, logHelper });

    await use(execCli);
  },
  execCliAsync: async ({ cwd, logHelper }, use) => {
    const closes: Array<() => void> = [];

    const exec = (command: string): void => {
      const { NODE_ENV: _, ...env } = process.env;
      const childProcess = spawn(`node "${RSTACK_BIN_PATH}" ${command}`, {
        cwd,
        env,
        shell: true,
      });

      const onData = (data: Buffer) => {
        logHelper.addLog(data.toString());
      };

      childProcess.stdout?.on('data', onData);
      childProcess.stderr?.on('data', onData);

      closes.push(() => {
        childProcess.stdout?.off('data', onData);
        childProcess.stderr?.off('data', onData);
        childProcess.kill();
      });
    };

    try {
      await use(exec);
    } finally {
      for (const close of closes) {
        close();
      }
    }
  },
});
