export interface MediaMeta<T extends string | string[] = string> {
  id: string;
  src: T;
  extendName: T;
  artist: string;
  title: string;
  tags: string[];
  createDate: string;
}
