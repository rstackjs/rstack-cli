import { discoverFmtPaths } from './discoverPaths.ts';
import { createFmtFileResolver } from './fileResolver.ts';
import { createIgnoreMatcher } from './ignore.ts';
import { createDirMatcher } from './pathHelpers.ts';
import type { DiscoverFmtFilesOptions, FmtFileRequest } from './types.ts';

/** Discovers worker-ready files without automatically reading Prettier config or ignore files. */
const discoverFmtFiles = async ({
  cwd,
  excludedDirPath,
  patterns,
  ignorePaths,
  withNodeModules,
  config,
}: DiscoverFmtFilesOptions): Promise<FmtFileRequest[]> => {
  const isExcluded = excludedDirPath
    ? createDirMatcher(excludedDirPath)
    : undefined;
  const isIgnored = await createIgnoreMatcher({
    config,
    cwd,
    ignorePaths,
    precheck: isExcluded,
  });
  const filePaths = await discoverFmtPaths({
    cwd,
    patterns,
    withNodeModules,
    isIgnored,
  });
  if (filePaths.length === 0) {
    return [];
  }

  const resolveFile = createFmtFileResolver(config);

  return Promise.all(filePaths.map((filePath) => resolveFile(filePath)));
};

export { discoverFmtFiles };
