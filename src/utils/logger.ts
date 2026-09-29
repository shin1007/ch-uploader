const prefix = (level: string) => `[${new Date().toISOString()}] [${level}]`;

export const logger = {
  info: (msg: string, ...rest: unknown[]) => console.log(prefix('INFO'), msg, ...rest),
  warn: (msg: string, ...rest: unknown[]) => console.warn(prefix('WARN'), msg, ...rest),
  error: (msg: string, ...rest: unknown[]) => console.error(prefix('ERROR'), msg, ...rest),
};
