/**
 * Minimal, geometric EMBER brand mark — an abstract warm spark / flame silhouette.
 * No excessive glows or sci-fi gradients.
 */
export default function EmberLogo({ size = 28, showText = false, showTagline = false }) {
  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <div
        className="flex items-center justify-center rounded-lg shrink-0"
        style={{
          width: size,
          height: size,
          backgroundColor: "var(--accent-soft)",
          border: "1px solid var(--accent-border)",
        }}
        aria-hidden="true"
      >
        <svg
          width={Math.round(size * 0.62)}
          height={Math.round(size * 0.62)}
          viewBox="0 0 24 24"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <path
            d="M12.6 2.5C12.3 5.7 9.9 7.5 8.1 9.8C6.3 12.1 5.5 14.3 6.2 16.9C6.9 19.6 9.3 21.5 12.1 21.5C15.5 21.5 18.2 18.9 18.2 15.4C18.2 12.8 16.9 10.6 15.2 9.1C15 10.7 14.1 11.7 13.1 12.3C14 9.2 14.1 5.9 12.6 2.5Z"
            fill="var(--accent-amber)"
          />
          <path
            d="M12 14.2C10.9 15.4 10.3 16.6 10.6 17.9C10.9 19 11.9 19.7 13 19.6C14.3 19.5 15.2 18.4 15 17C14.8 15.7 13.4 15.1 12 14.2Z"
            fill="#111214"
            fillOpacity="0.32"
          />
        </svg>
      </div>

      {showText && (
        <div className="flex flex-col leading-tight min-w-0">
          <span
            className="font-semibold tracking-tight text-sm"
            style={{ color: "var(--text-primary)", letterSpacing: "0.06em" }}
          >
            EMBER
          </span>
          {showTagline && (
            <span
              className="text-[11px] truncate"
              style={{ color: "var(--text-secondary)" }}
            >
              Learn Smarter. Think Deeper.
            </span>
          )}
        </div>
      )}
    </div>
  );
}
