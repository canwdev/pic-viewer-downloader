import zh from '@/locales/zh-CN.json';

type JsonPaths<T, Key extends keyof T = keyof T> = Key extends string
  ? T[Key] extends Record<string, any>
    ? `${Key}.${JsonPaths<T[Key]>}`
    : `${Key}`
  : never;

export function t(jsonPath: JsonPaths<typeof zh>): string {
  const paths: string[] = jsonPath.split('.');
  let msg: any = zh;

  for (const path of paths) {
    msg = msg[path];
    if (msg === undefined) return 'null';
  }

  return msg as string;
}
