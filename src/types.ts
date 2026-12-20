export interface BuzzTrendItem {
  rank: number;
  query: string;
  url: string;
  rankUp: number;
  rankDiff: number;
  childBuzz: string[];
  tweetCount: number;
  genre: string;
  positive: number;
  negative: number;
}

export interface HotBuzzItem {
  query: string;
  url: string;
}

export interface DelayRailItem {
  railName: string;
  url: string;
}

export interface DelayRailData {
  tabItems: string[];
  areaItems: Record<string, DelayRailItem[]>;
}

export interface PopularTweet {
  url: string;
  body: string;
  imageUrl?: string;
  rawImageUrl?: string;
  tweetId: string;
  quote?: number;
  reply?: number;
  rt?: number;
  like?: number;
  time: string;
  mediaType?: string;
  pos?: string;
}

export interface RealtimeTrendsResponse {
  success: boolean;
  timestamp: number;
  formattedTime: string;
  trends: BuzzTrendItem[];
  hotBuzz: HotBuzzItem[];
  popularTweets: PopularTweet[];
  railwayDelays: DelayRailData;
  error?: string;
}

export interface TimelineMedia {
  type: string;
  mediaUrl: string;
  rawMediaUrl?: string;
  thumbnailUrl?: string;
  rawThumbnailUrl?: string;
  displayUrl?: string;
  duration?: number;
}

export interface VideoPlayerTarget {
  url: string;
  streamUrl?: string;
  title: string;
  authorName?: string;
  authorHandle?: string;
  poster?: string;
  tweetId?: string;
  tweetUrl?: string;
  videoType?: "hls" | "mp4" | "youtube" | "embed";
  youtubeId?: string;
}

export interface ImagePreviewTarget {
  url: string;
  title?: string;
  filename?: string;
  tweetUrl?: string;
  authorName?: string;
  images?: {
    url: string;
    title?: string;
    filename?: string;
  }[];
  initialIndex?: number;
}

export interface TweetCard {
  url: string;
  title?: string;
  description?: string;
  domain?: string;
  imageUrl?: string;
}

export interface TweetPollChoice {
  label: string;
  count: number;
  percentage: number;
}

export interface TweetPoll {
  choices: TweetPollChoice[];
  totalVotes: number;
  endsAt?: string;
  timeLeftEn?: string;
}

export interface CommunityNote {
  text: string;
  entities?: any[];
}

export interface QuotedTweet {
  id: string;
  url: string;
  text: string;
  name: string;
  screenName: string;
  profileImage: string;
  createdAt?: number;
  formattedDateTime?: string;
  media: TimelineMedia[];
  possiblySensitive?: boolean;
}

export interface RichPostMeta {
  card?: TweetCard | null;
  quote?: QuotedTweet | null;
  poll?: TweetPoll | null;
  communityNote?: CommunityNote | null;
  views?: number;
  bookmarks?: number;
  possiblySensitive?: boolean;
  replyingToStatus?: string | null;
}

export interface TimelineTweet {
  id: string;
  url: string;
  displayText: string;
  displayTextBody?: string;
  createdAt: number;
  formattedTime?: string;
  formattedDateTime?: string;
  name: string;
  screenName: string;
  profileImage: string;
  rtCount: number;
  likesCount: number;
  replyCount: number;
  qtCount?: number;
  media: TimelineMedia[];
  hashtags?: string[];
  userUrl?: string;
  possiblySensitive?: boolean;
  inReplyTo?: string;
  rich?: RichPostMeta;
}

export interface ExtendedTweetDetailResponse {
  success: boolean;
  tweet: TimelineTweet | null;
  parentTweet: TimelineTweet | null;
  replies: TimelineTweet[];
  quotes: TimelineTweet[];
  rich: RichPostMeta | null;
  error?: string;
}

export interface AccountProfile {
  screenName: string;
  name: string;
  id?: string;
  description: string;
  location?: string;
  avatarUrl: string;
  rawAvatarUrl?: string;
  bannerUrl?: string;
  followers?: number;
  following?: number;
  tweetsCount?: number;
  mediaCount?: number;
  likesCount?: number;
  joined?: string;
  protected?: boolean;
  website?: { url: string; displayUrl: string } | null;
  verified?: boolean;
  verifiedType?: string;
  profileUrl: string;
}

export interface AccountDetailResponse {
  success: boolean;
  screenName: string;
  profile: AccountProfile | null;
  tweets: TimelineTweet[];
  totalResultsAvailable: number;
  nextOldestId?: string;
  tab: "posts" | "mentions";
  md: "t" | "h";
  mtype: "all" | "image" | "video";
  query?: string;
  until?: string;
  since?: string;
  minLikes?: number;
  timestamp: number;
  error?: string;
}

export interface KeywordSearchResponse {
  success: boolean;
  query: string;
  timestamp: number;
  totalResultsAvailable: number;
  nextOldestId?: string;
  tweets: TimelineTweet[];
  relatedHashtags?: string[];
  error?: string;
}

export interface SavedAccount {
  screenName: string;
  name: string;
  avatarUrl?: string;
  savedAt: number;
}

export interface BookmarkedTweet {
  id: string;
  text: string;
  name: string;
  screenName: string;
  profileImage?: string;
  thumbnailUrl?: string;
  formattedDateTime?: string;
  url?: string;
  savedAt: number;
}

export interface SearchHistoryItem {
  query: string;
  searchedAt: number;
}
