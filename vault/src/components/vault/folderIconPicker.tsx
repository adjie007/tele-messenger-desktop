import {For} from 'solid-js';
import I18n from '@lib/langPack';
import {FOLDER_ICONS, type FolderIconKey} from '@lib/vault/folderIcons';
import FolderGlyph from '@components/vault/folderGlyph';

export default function FolderIconPicker(props: {
  selected: FolderIconKey | undefined,
  onPick: (emoticon: string | undefined) => void
}) {
  return (
    <div class="folder-icon-picker">
      <For each={FOLDER_ICONS}>{(icon) => (
        <button
          type="button"
          class="folder-icon-picker-item"
          data-icon={icon.key}
          aria-label={`${I18n.format('Tele.FolderIcon', true)}: ${icon.emoticon}`}
          aria-pressed={props.selected === icon.key}
          onClick={() => props.onPick(props.selected === icon.key ? undefined : icon.emoticon)}
        >
          <FolderGlyph icon={icon.key} />
        </button>
      )}</For>
    </div>
  );
}
