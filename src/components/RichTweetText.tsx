import React from "react";

interface RichTweetTextProps {
  text: string;
  className?: string;
  onSelectAccount?: (screenName: string) => void;
  onSelectKeyword?: (keyword: string) => void;
}

const TOKEN_REGEX =
  /(https?:\/\/[^\s\u3000]+)|(@[A-Za-z0-9_]{1,15})|(#[^\s\u3000#、。,.!?！？()（）「」『』【】]+)/g;
const TRAILING_PUNCT_REGEX = /[。、．，」』）】〉》〕］｝！？”’"',.)\]]+$/;

export const RichTweetText: React.FC<RichTweetTextProps> = ({
  text,
  className = "",
  onSelectAccount,
  onSelectKeyword,
}) => {
  if (!text) return null;

  const nodes: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  const regex = new RegExp(TOKEN_REGEX.source, "g");
  let keyCounter = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(
        <React.Fragment key={`t-${keyCounter++}`}>
          {text.slice(lastIndex, match.index)}
        </React.Fragment>
      );
    }

    const fullMatch = match[0];

    if (match[1]) {
      // URL token
      const trailingMatch = fullMatch.match(TRAILING_PUNCT_REGEX);
      const trailing = trailingMatch ? trailingMatch[0] : "";
      const cleanUrl = trailing ? fullMatch.slice(0, -trailing.length) : fullMatch;

      let safeHref: string | null = null;
      try {
        const parsed = new URL(cleanUrl);
        if (parsed.protocol === "http:" || parsed.protocol === "https:") {
          safeHref = parsed.toString();
        }
      } catch {
        safeHref = null;
      }

      if (safeHref) {
        nodes.push(
          <React.Fragment key={`u-${keyCounter++}`}>
            <a
              href={safeHref}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => e.stopPropagation()}
              className="text-sky-600 dark:text-sky-400 hover:underline underline-offset-2 break-all"
            >
              {cleanUrl}
            </a>
            {trailing}
          </React.Fragment>
        );
      } else {
        nodes.push(<React.Fragment key={`u-${keyCounter++}`}>{fullMatch}</React.Fragment>);
      }
    } else if (match[2]) {
      // @mention token
      const prevChar = match.index > 0 ? text[match.index - 1] : "";
      const isEmailPart = /[A-Za-z0-9._%+-]/.test(prevChar);
      const handle = fullMatch.slice(1);

      if (!isEmailPart && onSelectAccount) {
        nodes.push(
          <button
            key={`m-${keyCounter++}`}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onSelectAccount(handle);
            }}
            className="text-sky-600 dark:text-sky-400 hover:underline underline-offset-2 font-medium cursor-pointer"
          >
            {fullMatch}
          </button>
        );
      } else {
        nodes.push(<React.Fragment key={`m-${keyCounter++}`}>{fullMatch}</React.Fragment>);
      }
    } else if (match[3]) {
      // #hashtag token
      const tag = fullMatch.slice(1);
      if (tag && onSelectKeyword) {
        nodes.push(
          <button
            key={`h-${keyCounter++}`}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onSelectKeyword(tag);
            }}
            className="text-sky-600 dark:text-sky-400 hover:underline underline-offset-2 cursor-pointer"
          >
            {fullMatch}
          </button>
        );
      } else {
        nodes.push(<React.Fragment key={`h-${keyCounter++}`}>{fullMatch}</React.Fragment>);
      }
    }

    lastIndex = match.index + fullMatch.length;
  }

  if (lastIndex < text.length) {
    nodes.push(
      <React.Fragment key={`t-${keyCounter++}`}>{text.slice(lastIndex)}</React.Fragment>
    );
  }

  return <p className={className}>{nodes}</p>;
};
