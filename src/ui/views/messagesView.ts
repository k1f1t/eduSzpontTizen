import { MessageFolder, MessageItem } from '../../models/unified';
import { esc } from '../helpers';
import { iconSvg } from '../icons';

export function renderMessagesView(params: {
  folder: MessageFolder;
  messages: MessageItem[];
  selectedMessage: MessageItem | null;
  loading: boolean;
  error: string | null;
}): string {
  const { folder, messages, selectedMessage, loading, error } = params;

  return `
    <div class="m3-header">
      <div>
        <div class="m3-title">Wiadomości</div>
        <div class="m3-subtitle">${folder === 'received' ? 'Odebrane' : folder === 'sent' ? 'Wysłane' : 'Kosz'} (${messages.length})</div>
      </div>
      <div class="m3-actions" data-nav-zone="header" data-nav-axis="horizontal" data-zone-left="sidebar" data-zone-down="msg-list">
        <button class="m3-chip ${folder === 'received' ? 'selected' : ''}" data-focusable="true" data-focus-id="msg-folder-received" data-msg-folder="received">Odebrane</button>
        <button class="m3-chip ${folder === 'sent' ? 'selected' : ''}" data-focusable="true" data-focus-id="msg-folder-sent" data-msg-folder="sent">Wysłane</button>
        <button class="m3-chip ${folder === 'deleted' ? 'selected' : ''}" data-focusable="true" data-focus-id="msg-folder-deleted" data-msg-folder="deleted">Kosz</button>
        <button class="m3-btn m3-btn-filled" data-focusable="true" data-focus-id="compose-msg" data-action="compose-msg">
          ${iconSvg('edit', 18)}
          <span>Nowa</span>
        </button>
      </div>
    </div>

    ${error ? `<div class="m3-notice err" style="margin-bottom:14px;">${esc(error)}</div>` : ''}

    <div class="m3-split">
      <div class="m3-pane" data-nav-zone="msg-list" data-nav-axis="vertical" data-nav-remember="true" data-zone-up="header" data-zone-left="sidebar" data-zone-right="msg-detail">
        ${
          loading && messages.length === 0
            ? '<div class="m3-empty">Ładowanie wiadomości...</div>'
            : messages.length === 0
              ? '<div class="m3-empty">Brak wiadomości w tym folderze.</div>'
              : messages
                  .map((m) => {
                    const isSel = selectedMessage?.globalKey === m.globalKey;
                    return `
                      <button class="m3-row ${isSel ? 'selected' : ''}" data-focusable="true" data-focus-id="msg-${esc(m.globalKey)}" data-msg-key="${esc(m.globalKey)}">
                        <div style="min-width:0; flex:1;">
                          <div class="m3-row-title" style="white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">
                            ${m.isUnread ? '<span class="m3-tag primary" style="margin-right:6px;">Nowa</span>' : ''}${esc(m.subject)}
                          </div>
                          <div class="m3-row-meta" style="white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">
                            ${esc(m.correspondent)}
                          </div>
                        </div>
                        <div class="m3-row-meta" style="flex-shrink:0;">${esc(m.sentAt.slice(0, 10))}</div>
                      </button>`;
                  })
                  .join('')
        }
      </div>

      <div class="m3-pane" data-nav-zone="msg-detail" data-nav-axis="vertical" data-zone-up="header" data-zone-left="msg-list">
        ${
          selectedMessage
            ? `
          <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:14px; padding-bottom:12px; border-bottom:1px solid var(--md-divider);">
            <div>
              <div style="font-size:20px; font-weight:500;">${esc(selectedMessage.subject)}</div>
              <div class="m3-row-meta" style="margin-top:4px;">
                ${selectedMessage.folder === 'sent' ? 'Do' : 'Od'}: ${esc(selectedMessage.correspondent)} • ${esc(selectedMessage.sentAt)}
              </div>
            </div>
            <button class="m3-btn m3-btn-tonal" data-focusable="true" data-focus-id="reply-msg" data-action="reply-msg">
              ${iconSvg('reply', 18)}
              <span>Odpowiedz</span>
            </button>
          </div>
          <div class="m3-msg-body" data-focusable="true" data-focus-id="msg-body-scroll" data-scrollable-focus="true">${esc(selectedMessage.body ?? 'Ładowanie treści...')}</div>
          ${
            selectedMessage.attachments && selectedMessage.attachments.length > 0
              ? `<div style="display:flex; gap:8px; flex-wrap:wrap; margin-top:4px;">
                  ${selectedMessage.attachments.map((a) => `<span class="m3-tag">${esc(a.name)}</span>`).join('')}
                </div>`
              : ''
          }
        `
            : '<div class="m3-empty">Wybierz wiadomość z listy po lewej.</div>'
        }
      </div>
    </div>
  `;
}
