import { logger } from './logger';
import { channelEvent } from './channelEvent';

interface HistoryItemBase {
  pid: number | string;
  userId?: number;
  user?: string;
  title?: string;
  comment?: string;
  tags?: string[];
  /* pixiv unlisted artwork id */
  unlistedId?: string;
  /* booru site's image rating */
  rating?: string;
  source?: string;
}

type HistoryItem = HistoryItemBase & { page?: Uint8Array };

export type HistoryData = HistoryItemBase & { page?: number };

export type HistoryImportObject = HistoryItemBase & { page?: Record<string, number> };

interface CacheItem {
  pid: number | string;
  page: Uint8Array | null;
}

type HistoryCache = Map<string, CacheItem['page']>;

type Subscription = (val: HistoryCache) => void;

const enum DbEvents {
  SYNC = 'db.sync',
  CLEAR = 'db.clear'
}

type DBEventArgsMap = {
  [DbEvents.SYNC]: CacheItem | CacheItem[];
  [DbEvents.CLEAR]: never;
};

const DB_NAME = 'PdlHistory';
const HISTORY_STORE = 'history';
const FILEHANDLE_STORE = 'filehandle';
const DIRECTORY_HANDLE_NAME = 'directory-handle';

let dbPromise: Promise<IDBDatabase> | undefined;

function ensureStores(db: IDBDatabase) {
  if (!db.objectStoreNames.contains(HISTORY_STORE)) {
    db.createObjectStore(HISTORY_STORE, { keyPath: 'pid' });
  }

  if (!db.objectStoreNames.contains(FILEHANDLE_STORE)) {
    db.createObjectStore(FILEHANDLE_STORE);
  }
}

function openRaw(version?: number): Promise<IDBDatabase> {
  return new Promise<IDBDatabase>((resolve, reject) => {
    // 不指定版本打开已有数据库，避免 Dexie 内部版本号（原 version(5) 实际为 50）冲突。
    const request =
      version === undefined ? indexedDB.open(DB_NAME) : indexedDB.open(DB_NAME, version);

    request.onupgradeneeded = () => ensureStores(request.result);

    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => db.close();
      resolve(db);
    };

    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('IndexedDB open blocked.'));
  });
}

async function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;

  dbPromise = (async () => {
    let db = await openRaw();

    if (
      db.objectStoreNames.contains(HISTORY_STORE) &&
      db.objectStoreNames.contains(FILEHANDLE_STORE)
    ) {
      return db;
    }

    const nextVersion = db.version + 1;
    db.close();
    db = await openRaw(nextVersion);
    return db;
  })().catch((error) => {
    dbPromise = undefined;
    throw error;
  });

  return dbPromise;
}

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function transactionDone(transaction: IDBTransaction): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error ?? new Error('Transaction aborted.'));
  });
}

async function withStore<T>(
  storeName: string,
  mode: IDBTransactionMode,
  callback: (store: IDBObjectStore) => Promise<T> | T
): Promise<T> {
  const db = await openDb();
  const transaction = db.transaction(storeName, mode);
  const done = transactionDone(transaction);
  const result = await callback(transaction.objectStore(storeName));
  await done;
  return result;
}

class HistoryDb {
  #DIRECTORY_HANDLE_NAME = DIRECTORY_HANDLE_NAME;

  protected throwIfInvalidNumber(numOrString: number | string): number | string {
    if (typeof numOrString === 'string') {
      if (numOrString === '') {
        return logger.throw('Invalid argument: can not be "".', RangeError);
      }
      return numOrString;
    }

    if (numOrString < 0 || !Number.isSafeInteger(numOrString)) {
      logger.throw(`Invalid number: ${numOrString}, must be a non-negative integer.`, RangeError);
    }

    return numOrString;
  }

  public async add(historyData: HistoryData) {
    const { pid, page } = historyData;

    if (page !== undefined) this.throwIfInvalidNumber(page);

    const db = await openDb();
    const transaction = db.transaction(HISTORY_STORE, 'readwrite');
    const done = transactionDone(transaction);
    const store = transaction.objectStore(HISTORY_STORE);

    if (page !== undefined) {
      const getRequest = store.get(pid);
      getRequest.onsuccess = () => {
        const historyItem = getRequest.result as HistoryItem | undefined;

        if (historyItem && historyItem.page === undefined) {
          // all pages have been downloaded, update artwork meta
          delete historyData.page;
          store.put(historyData as unknown as HistoryItem);
        } else {
          // historyItem = undefined: not downloaded
          // historyItem.page !== undefined: not fully downloaded
          const u8arr = HistoryDb.updatePageData(page, historyItem?.page);
          store.put({ ...historyData, page: u8arr });
        }
      };
    } else {
      // all pages downloaded
      store.put(historyData as unknown as HistoryItem);
    }

    await done;
  }

  public async import(objArr: HistoryImportObject[]) {
    const historyItems = objArr.map((historyObj) => {
      if (historyObj.page) {
        return { ...historyObj, page: new Uint8Array(Object.values(historyObj.page)) };
      } else {
        return historyObj;
      }
    }) as HistoryItem[];

    const db = await openDb();
    const transaction = db.transaction(HISTORY_STORE, 'readwrite');
    const done = transactionDone(transaction);
    const store = transaction.objectStore(HISTORY_STORE);

    for (const item of historyItems) store.put(item);

    await done;
  }

  public async has(pid: number | string, page?: number): Promise<boolean> {
    if (page === undefined) {
      return !!(await this.get(pid));
    } else {
      this.throwIfInvalidNumber(page);
      const historyItem = await this.get(pid);

      if (!historyItem) return false;
      if (!historyItem.page) return true;
      return HistoryDb.isPageInData(page, historyItem.page);
    }
  }

  public get(pid: number | string): Promise<HistoryItem | undefined> {
    pid = this.throwIfInvalidNumber(pid);
    return withStore(HISTORY_STORE, 'readonly', (store) =>
      requestToPromise(store.get(pid) as IDBRequest<HistoryItem | undefined>)
    );
  }

  public getAll(): Promise<HistoryItem[]> {
    return withStore(HISTORY_STORE, 'readonly', (store) =>
      requestToPromise(store.getAll() as IDBRequest<HistoryItem[]>)
    );
  }

  public clear(): Promise<void> {
    return withStore(HISTORY_STORE, 'readwrite', (store) => requestToPromise(store.clear()));
  }

  public getDirectoryHandle() {
    return withStore(FILEHANDLE_STORE, 'readonly', (store) =>
      requestToPromise(
        store.get(this.#DIRECTORY_HANDLE_NAME) as IDBRequest<FileSystemDirectoryHandle | undefined>
      )
    );
  }

  public setDirectoryHandle(dirHandle: FileSystemDirectoryHandle) {
    return withStore(FILEHANDLE_STORE, 'readwrite', (store) =>
      requestToPromise(store.put(dirHandle, this.#DIRECTORY_HANDLE_NAME)).then(() => undefined)
    );
  }

  static updatePageData(page: number, pageData?: Uint8Array): Uint8Array {
    const byteIndex = Math.floor(page / 8);
    const bitIndex = page % 8;

    if (!pageData) {
      const newArr = new Uint8Array(byteIndex + 1);
      newArr[byteIndex] |= 1 << bitIndex;

      return newArr;
    } else if (byteIndex > pageData.length - 1) {
      const newArr = new Uint8Array(byteIndex + 1);
      newArr.set(pageData);
      newArr[byteIndex] |= 1 << bitIndex;

      return newArr;
    } else {
      pageData[byteIndex] |= 1 << bitIndex;
      return pageData;
    }
  }

  static isPageInData(page: number, pageData: Uint8Array): boolean {
    const byteIndex = Math.floor(page / 8);
    const bitIndex = page % 8;
    return !(byteIndex > pageData.length - 1) && (pageData[byteIndex] & (1 << bitIndex)) !== 0;
  }
}


class CachedHistoryDb extends HistoryDb {
  protected cache: HistoryCache = new Map();

  private initCachePromise: Promise<void>;

  constructor() {
    super();

    this.initCachePromise = this.initCache();

    this.initChannel();
  }

  protected async initCache() {
    logger.time('loadDb');
    const historyItems = await this.getAll();

    let historyItem: HistoryItem;
    for (let i = 0; (historyItem = historyItems[i++]); ) {
      const { pid, page = null } = historyItem;
      this.cache.set(pid + '', page);
    }
    logger.timeEnd('loadDb');
  }

  protected initChannel() {
    channelEvent.on<DBEventArgsMap, DbEvents.SYNC>(DbEvents.SYNC, (items) => {
      if (Array.isArray(items)) {
        items.forEach((item) => {
          this.cache.set(item.pid + '', item.page);
        });

        logger.info('Sync database cache:', items.length);
      } else {
        this.cache.set(items.pid + '', items.page);
      }
    });

    channelEvent.on<DBEventArgsMap, DbEvents.CLEAR>(DbEvents.CLEAR, () => {
      this.cache.clear();
      logger.info('clear database cache');
    });
  }

  protected updateCache(item: CacheItem | CacheItem[]) {
    if (Array.isArray(item)) {
      item.forEach((cache) => {
        this.cache.set(cache.pid + '', cache.page);
      });
    } else {
      this.cache.set(item.pid + '', item.page);
    }

    channelEvent.emit<DBEventArgsMap, DbEvents.SYNC>(DbEvents.SYNC, item);
  }

  protected clearCache() {
    this.cache.clear();

    channelEvent.emit<DBEventArgsMap, DbEvents.CLEAR>(DbEvents.CLEAR);
  }

  private async getCache(pid: number | string): Promise<CacheItem['page'] | undefined> {
    pid = this.throwIfInvalidNumber(pid);
    await this.initCachePromise;
    return this.cache.get(pid + '');
  }

  public async add(historyData: HistoryData): Promise<void> {
    const { pid, page } = historyData;

    if (page === undefined) {
      // all pages downloaded
      !(await this.has(pid)) && this.updateCache({ pid, page: null });
    } else {
      // only one page downloaded
      this.throwIfInvalidNumber(page);

      const pageData = await this.getCache(pid);
      if (pageData !== null) {
        // not downloaded | not fully downloaded
        this.updateCache({ pid, page: HistoryDb.updatePageData(page, pageData) });
      } else {
        this.updateCache({ pid, page: null });
      }
    }

    return super.add(historyData);
  }

  public import(objArr: HistoryImportObject[]) {
    const cacheItems: CacheItem[] = objArr.map((historyObj) => {
      return {
        pid: historyObj.pid,
        page: historyObj.page ? new Uint8Array(Object.values(historyObj.page)) : null
      };
    });

    this.updateCache(cacheItems);

    return super.import(objArr);
  }

  public async has(pid: number | string, page?: number): Promise<boolean> {
    pid = this.throwIfInvalidNumber(pid);
    await this.initCachePromise;

    if (page === undefined) {
      return this.cache.has(pid + '');
    } else {
      this.throwIfInvalidNumber(page);

      const cachesData = await this.getCache(pid);

      if (cachesData === undefined) return false;
      if (cachesData === null) return true;
      return HistoryDb.isPageInData(page, cachesData);
    }
  }

  public clear(): Promise<void> {
    this.clearCache();
    return super.clear();
  }
}

class ReadableHistoryDb extends CachedHistoryDb {
  private subscribers: Set<Subscription> = new Set();

  private runSubscription() {
    logger.info('runSubscription', this.subscribers.size);

    this.subscribers.forEach((subscription) => {
      subscription(this.cache);
    });
  }

  protected async initCache(): Promise<void> {
    await super.initCache();

    this.runSubscription();
  }

  protected initChannel() {
    super.initChannel();

    const runSubscription = this.runSubscription.bind(this);

    channelEvent.on<DBEventArgsMap, DbEvents.SYNC>(DbEvents.SYNC, runSubscription);
    channelEvent.on<DBEventArgsMap, DbEvents.CLEAR>(DbEvents.CLEAR, runSubscription);
  }

  protected updateCache(item: CacheItem | CacheItem[]): void {
    super.updateCache(item);
    this.runSubscription();
  }

  protected clearCache(): void {
    super.clearCache();
    this.runSubscription();
  }

  public subscribe(subscription: Subscription): () => void {
    this.subscribers.add(subscription);
    subscription(this.cache);
    return () => {
      this.subscribers.delete(subscription);
    };
  }
}

export const historyDb = new ReadableHistoryDb();
