/* eslint-disable no-console */
type Level = 'DEBUG' | 'INFO' | 'WARN' | 'ERROR';

const log = (level: Level, message: string): void => {
  const line = `${new Date().toISOString()} [${level}] ${message}`;
  if (level === 'ERROR') console.error(line);
  else if (level === 'WARN') console.warn(line);
  else console.log(line);
};

export const logger = {
  debug: (m: string) => process.env.DEBUG_LOG && log('DEBUG', m),
  info: (m: string) => log('INFO', m),
  warn: (m: string) => log('WARN', m),
  error: (m: string) => log('ERROR', m),
};
