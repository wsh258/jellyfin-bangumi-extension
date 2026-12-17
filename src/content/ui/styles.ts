export const SHADOW_STYLES = `
:host {
  display: block;
  margin: 18px 0 24px;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "PingFang SC", "Microsoft YaHei", sans-serif;
  color: #e6e8ef;
  --bgm-pink: #f09199;
  --bgm-pink-soft: rgba(240, 145, 153, 0.16);
  --jf-blue: #00a4dc;
  --bg-card: rgba(20, 22, 29, 0.86);
  --bg-elevated: rgba(31, 34, 44, 0.92);
  --border: rgba(255, 255, 255, 0.1);
  --text-muted: #9aa1b2;
  --radius: 12px;
}

* {
  box-sizing: border-box;
}

a {
  color: var(--jf-blue);
  text-decoration: none;
}

a:hover {
  text-decoration: underline;
}

.jf-bgm-stack {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.card {
  background: var(--bg-card);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  padding: 16px 18px;
  backdrop-filter: blur(12px);
  box-shadow: 0 8px 28px rgba(0, 0, 0, 0.35);
}

.card-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  margin-bottom: 14px;
}

.brand {
  display: flex;
  align-items: center;
  gap: 8px;
  font-weight: 600;
  font-size: 14px;
}

.brand-dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: linear-gradient(135deg, var(--bgm-pink), var(--jf-blue));
}

.badge {
  display: inline-flex;
  align-items: center;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 500;
  background: rgba(255, 255, 255, 0.08);
  color: #cfd5e3;
}

.badge-pink {
  background: var(--bgm-pink-soft);
  color: #ffb8bf;
}

.btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  padding: 6px 12px;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: rgba(255, 255, 255, 0.06);
  color: #eef1f7;
  font-size: 12px;
  cursor: pointer;
  transition: background 0.15s ease, border-color 0.15s ease;
}

.btn:hover:not(:disabled) {
  background: rgba(255, 255, 255, 0.13);
  border-color: rgba(255, 255, 255, 0.22);
}

.btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.btn-primary {
  background: var(--bgm-pink);
  border-color: var(--bgm-pink);
  color: #16181f;
  font-weight: 600;
}

.btn-primary:hover:not(:disabled) {
  background: #f5a6ad;
  border-color: #f5a6ad;
}

.btn-active {
  background: var(--jf-blue);
  border-color: var(--jf-blue);
  color: #fff;
  font-weight: 600;
}

.btn-sm {
  padding: 4px 9px;
  font-size: 11.5px;
}

.rating-body {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 18px;
  align-items: center;
}

@media (max-width: 720px) {
  .rating-body {
    grid-template-columns: 1fr;
  }
}

.subject-overview {
  display: flex;
  align-items: center;
  gap: 14px;
}

.subject-cover {
  width: 66px;
  height: 92px;
  border-radius: 8px;
  object-fit: cover;
  background: rgba(255, 255, 255, 0.05);
  flex-shrink: 0;
}

.score-block {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.score-main {
  display: flex;
  align-items: baseline;
  gap: 8px;
}

.score-num {
  font-size: 32px;
  font-weight: 700;
  line-height: 1;
  color: var(--bgm-pink);
}

.rank-tag {
  font-size: 12px;
  font-weight: 600;
  color: #ffd17c;
  background: rgba(255, 209, 124, 0.14);
  padding: 2px 7px;
  border-radius: 6px;
}

.subject-title {
  font-size: 14px;
  font-weight: 600;
  color: #fff;
  max-width: 260px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.subject-meta {
  font-size: 12px;
  color: var(--text-muted);
}

.dist-chart {
  display: grid;
  grid-template-columns: repeat(10, minmax(18px, 1fr));
  gap: 6px;
  align-items: end;
  height: 76px;
  padding: 8px 10px 4px;
  background: rgba(255, 255, 255, 0.03);
  border-radius: 8px;
}

.dist-col {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: flex-end;
  height: 100%;
  gap: 4px;
}

.dist-bar-wrap {
  width: 100%;
  flex: 1;
  display: flex;
  align-items: flex-end;
}

.dist-bar {
  width: 100%;
  min-height: 2px;
  border-radius: 3px 3px 0 0;
  background: linear-gradient(180deg, var(--bgm-pink), rgba(240, 145, 153, 0.45));
  transition: height 0.2s ease;
}

.dist-label {
  font-size: 10px;
  color: var(--text-muted);
}

.tags-row {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 12px;
}

.tag-chip {
  font-size: 11px;
  padding: 2px 8px;
  border-radius: 6px;
  background: rgba(255, 255, 255, 0.06);
  color: #cfd5e3;
}

.collection-bar {
  margin-top: 14px;
  padding-top: 12px;
  border-top: 1px solid var(--border);
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.collection-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.stars-row {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  flex-wrap: wrap;
}

.rate-pill {
  min-width: 24px;
  height: 24px;
  padding: 0 5px;
  border-radius: 6px;
  border: 1px solid var(--border);
  background: rgba(255, 255, 255, 0.04);
  color: #cfd5e3;
  font-size: 11.5px;
  cursor: pointer;
}

.rate-pill.active {
  background: var(--bgm-pink);
  border-color: var(--bgm-pink);
  color: #16181f;
  font-weight: 700;
}

.input {
  background: rgba(0, 0, 0, 0.28);
  border: 1px solid var(--border);
  border-radius: 8px;
  color: #eef1f7;
  padding: 6px 10px;
  font-size: 12.5px;
  outline: none;
}

.input:focus {
  border-color: var(--jf-blue);
}

.comment-input-inline {
  flex: 1;
  min-width: 180px;
}

.muted {
  color: var(--text-muted);
  font-size: 12px;
}

.warning-box {
  padding: 10px 12px;
  border-radius: 8px;
  background: rgba(255, 193, 7, 0.12);
  border: 1px solid rgba(255, 193, 7, 0.28);
  color: #ffe08a;
  font-size: 12.5px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}

/* Comments section */
.comment-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
  margin-bottom: 12px;
}

.toolbar-group {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.comment-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.comment-item {
  display: flex;
  gap: 12px;
  padding: 12px;
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.03);
  border: 1px solid rgba(255, 255, 255, 0.06);
}

.avatar {
  width: 36px;
  height: 36px;
  border-radius: 50%;
  object-fit: cover;
  flex-shrink: 0;
  background: rgba(240, 145, 153, 0.22);
  display: flex;
  align-items: center;
  justify-content: center;
  font-weight: 700;
  font-size: 14px;
  color: #ffd0d5;
  overflow: hidden;
}

.avatar img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.comment-main {
  flex: 1;
  min-width: 0;
}

.comment-meta {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  margin-bottom: 5px;
  font-size: 12px;
}

.comment-author {
  font-weight: 600;
  color: #f3f5fa;
}

.comment-floor {
  color: var(--bgm-pink);
  font-size: 11px;
}

.comment-time {
  color: var(--text-muted);
  font-size: 11px;
}

.comment-body {
  font-size: 13.5px;
  line-height: 1.6;
  color: #e4e7f0;
  word-break: break-word;
}

.comment-body blockquote {
  margin: 6px 0;
  padding: 6px 10px;
  border-left: 3px solid var(--bgm-pink);
  background: rgba(255, 255, 255, 0.04);
  color: #b7bece;
  border-radius: 0 6px 6px 0;
}

.comment-body code {
  padding: 1px 5px;
  border-radius: 4px;
  background: rgba(255, 255, 255, 0.08);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 12px;
}

.comment-body .bgm-emoji {
  height: 22px;
  width: auto;
  vertical-align: -4px;
  margin: 0 1px;
  display: inline-block;
}

.comment-body .bgm-emoji.bgm-sticker {
  height: auto;
  max-height: 44px;
  max-width: 64px;
  vertical-align: middle;
}

.comment-body .bgm-img-link {
  display: inline-block;
  margin: 6px 6px 2px 0;
  max-width: 100%;
  vertical-align: top;
}

.comment-body .bgm-comment-img {
  display: block;
  max-width: min(360px, 100%);
  max-height: 280px;
  border-radius: 8px;
  object-fit: contain;
  cursor: zoom-in;
  background: rgba(255, 255, 255, 0.05);
  border: 1px solid rgba(255, 255, 255, 0.08);
  transition: opacity 0.15s ease, filter 0.15s ease;
}

.comment-body .bgm-img-error {
  display: inline-block;
  padding: 4px 8px;
  border-radius: 6px;
  font-size: 12px;
  background: rgba(255, 255, 255, 0.06);
  border: 1px solid rgba(255, 255, 255, 0.12);
  color: #cfd5e3;
}

.bgm-mask {
  background: #3a3e4d;
  color: transparent;
  border-radius: 4px;
  padding: 0 4px;
  cursor: pointer;
  transition: color 0.15s ease, background 0.15s ease;
  user-select: none;
}

.bgm-mask:not(.revealed) .bgm-comment-img {
  filter: blur(14px);
  opacity: 0.2;
  pointer-events: none;
}

.hide-spoilers-off .bgm-mask .bgm-comment-img {
  filter: none;
  opacity: 1;
  pointer-events: auto;
}

.bgm-mask:not(.revealed) .bgm-emoji {
  opacity: 0.12;
  filter: blur(6px);
}

.hide-spoilers-off .bgm-mask .bgm-emoji {
  opacity: 1;
  filter: none;
}

.bgm-mask.revealed,
.hide-spoilers-off .bgm-mask {
  background: rgba(255, 255, 255, 0.12);
  color: #eef1f7;
  user-select: text;
}

.sub-replies {
  margin-top: 10px;
  padding-left: 10px;
  border-left: 2px solid rgba(255, 255, 255, 0.1);
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.sub-reply {
  font-size: 12.5px;
  line-height: 1.5;
  color: #d6dae6;
}

.pagination {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  margin-top: 14px;
}

/* Modal */
.modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 99999;
  background: rgba(0, 0, 0, 0.68);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
}

.modal-panel {
  width: min(560px, 100%);
  max-height: 86vh;
  overflow-y: auto;
  background: #1b1e28;
  border: 1px solid rgba(255, 255, 255, 0.16);
  border-radius: 14px;
  padding: 18px;
  box-shadow: 0 18px 48px rgba(0, 0, 0, 0.55);
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.modal-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.modal-title {
  font-size: 15px;
  font-weight: 700;
}

.candidate-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  max-height: 280px;
  overflow-y: auto;
}

.candidate-item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 10px;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: rgba(255, 255, 255, 0.03);
  cursor: pointer;
  text-align: left;
  color: inherit;
}

.candidate-item:hover {
  border-color: var(--bgm-pink);
  background: rgba(240, 145, 153, 0.1);
}

.candidate-item img {
  width: 38px;
  height: 52px;
  object-fit: cover;
  border-radius: 5px;
  flex-shrink: 0;
}

/* Lightbox */
.lightbox-backdrop {
  position: fixed;
  inset: 0;
  z-index: 100000;
  background: rgba(0, 0, 0, 0.85);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  padding: 20px;
}

.lightbox-img {
  max-width: 92vw;
  max-height: 82vh;
  object-fit: contain;
  border-radius: 8px;
  box-shadow: 0 12px 42px rgba(0, 0, 0, 0.65);
  background: rgba(20, 22, 29, 0.7);
}

.lightbox-bar {
  display: flex;
  align-items: center;
  gap: 10px;
}

.skeleton {
  height: 68px;
  border-radius: 10px;
  background: linear-gradient(
    90deg,
    rgba(255, 255, 255, 0.04) 25%,
    rgba(255, 255, 255, 0.09) 50%,
    rgba(255, 255, 255, 0.04) 75%
  );
  background-size: 200% 100%;
  animation: shimmer 1.2s infinite linear;
}

@keyframes shimmer {
  0% { background-position: 200% 0; }
  100% { background-position: -200% 0; }
}
`;
