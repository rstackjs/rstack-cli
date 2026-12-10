import path from 'node:path';

type RelativePathResolver = (filePath: string) => string;

const toPosixPath: (filePath: string) => string =
  path.sep === '\\'
    ? (filePath) => filePath.replaceAll('\\', '/')
    : (filePath) => filePath;

const createRelativePathResolver = (rootPath: string): RelativePathResolver => {
  const rootPrefix = rootPath.endsWith(path.sep)
    ? rootPath
    : `${rootPath}${path.sep}`;

  return (filePath) =>
    filePath === rootPath
      ? ''
      : filePath.startsWith(rootPrefix)
        ? filePath.slice(rootPrefix.length)
        : path.relative(rootPath, filePath);
};

const createDirMatcher = (dirPath: string): ((filePath: string) => boolean) => {
  const prefix = dirPath.endsWith(path.sep) ? dirPath : `${dirPath}${path.sep}`;
  return (filePath) => filePath === dirPath || filePath.startsWith(prefix);
};

/** Prettier only inspects a file's shebang when its basename contains no dot. */
const hasDottedBasename = (filePath: string): boolean =>
  path.basename(filePath).includes('.');

export {
  createDirMatcher,
  createRelativePathResolver,
  hasDottedBasename,
  toPosixPath,
};
export type { RelativePathResolver };
