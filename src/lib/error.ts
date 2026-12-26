export class RequestError extends Error {
  public url: string;
  public status: number;

  constructor(url: string, status: number) {
    super(status + ' ' + url);
    this.name = 'RequestError';
    this.url = url;
    this.status = status;
  }
}

export class CancelError extends Error {
  constructor() {
    super('用户已取消。');
    this.name = 'CancelError';
  }
}

export class JsonDataError extends Error {
  constructor(msg: string) {
    super(msg);
    this.name = 'JsonDataError';
  }
}

export class TimoutError extends Error {
  constructor(msg: string) {
    super(msg);
    this.name = 'TimoutError';
  }
}

export class PermissionError extends Error {
  constructor() {
    super('权限被拒绝。');
    this.name = 'PermissionError';
  }
}

export class InvalidPostError extends Error {
  constructor(id: string) {
    super(`无效的作品 ID：${id}`);
    this.name = 'InvalidPostError';
  }
}
