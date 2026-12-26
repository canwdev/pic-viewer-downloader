import type {
  PixivAjaxResponse,
  FollowLatest,
  AllProfile,
  UgoiraMeta,
  ArtworkPage,
  ArtworkDetail,
  FollowLatestMode,
  UserData,
  SeriesData
} from './types';
import { RequestError, JsonDataError } from '@/lib/error';
import { ApiBase } from '../base/api';
import type { PixivTagLocale } from '@/lib/store/siteFeature';

class PixivApi extends ApiBase {
  async getJSON<T>(url: string, init?: RequestInit): Promise<T> {
    const data: PixivAjaxResponse<T> = await super.getJSON(url, init);
    if (data.error) throw new JsonDataError(data.message);
    return data.body;
  }

  async getArtworkHtml(illustId: string, lang: PixivTagLocale): Promise<string> {
    const res = await this.fetch(`/artworks/${illustId}?lang=${lang}`);
    if (!res.ok) throw new RequestError(res.url, res.status);
    return await res.text();
  }

  getArtworkDoc(illustId: string, lang: PixivTagLocale): Promise<Document> {
    return this.getDoc(`/artworks/${illustId}?lang=${lang}`);
  }

  getArtworkDetail(illustId: string, lang: PixivTagLocale): Promise<ArtworkDetail> {
    return this.getJSON<ArtworkDetail>(`/ajax/illust/${illustId}?lang=${lang}`);
  }

  getArtworkPages(illustId: string): Promise<ArtworkPage[]> {
    return this.getJSON<ArtworkPage[]>(`/ajax/illust/${illustId}/pages`);
  }

  getUnlistedArtworkDetail(unlistedId: string, lang: PixivTagLocale): Promise<ArtworkDetail> {
    return this.getJSON<ArtworkDetail>(`/ajax/illust/unlisted/${unlistedId}?lang=${lang}`);
  }

  getFollowLatestWorks(page: number, mode: FollowLatestMode = 'all'): Promise<FollowLatest> {
    return this.getJSON<FollowLatest>(`/ajax/follow_latest/illust?p=${page}&mode=${mode}&lang=jp`);
  }

  getUserAllProfile(userId: string): Promise<AllProfile> {
    return this.getJSON<AllProfile>('/ajax/user/' + userId + '/profile/all');
  }

  getUgoiraMeta(illustId: string): Promise<UgoiraMeta> {
    return this.getJSON<UgoiraMeta>('/ajax/illust/' + illustId + '/ugoira_meta');
  }

  getUserData(userId: string): Promise<UserData> {
    return this.getJSON<UserData>('/ajax/user/' + userId);
  }

  getSeriesData(seriesId: string, page: number): Promise<SeriesData> {
    return this.getJSON<SeriesData>(`/ajax/series/${seriesId}?p=${page}`);
  }
}

export const pixivApi = new PixivApi();
