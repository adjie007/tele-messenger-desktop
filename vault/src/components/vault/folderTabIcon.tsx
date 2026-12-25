import {createSignal, Show} from 'solid-js';
import rootScope from '@lib/rootScope';
import type {FolderIconKey, ResolvedFolderIcon} from '@lib/vault/folderIcons';
import FolderAnimatedIcon from '@components/sidebarLeft/foldersSidebarContent/folderAnimatedIcon';
import FolderGlyph from '@components/vault/folderGlyph';

export default function FolderTabIcon(props: {icon: ResolvedFolderIcon, fallback: FolderIconKey, dontAnimate?: boolean, color?: string, size?: number}) {
  const [failed, setFailed] = createSignal<DocId>();
  const shown = (): ResolvedFolderIcon => props.icon.kind === 'custom' && props.icon.docId === failed() ?
    {kind: 'glyph', key: props.fallback} :
    props.icon;

  return (
    <span class="folder-tab-icon" aria-hidden="true">
      <Show when={shown().kind === 'glyph' && shown() as {kind: 'glyph', key: FolderIconKey}} keyed>
        {(icon) => <FolderGlyph icon={icon.key} />}
      </Show>
      <Show when={shown().kind !== 'glyph' && shown()} keyed>
        {(icon) => (
          <FolderAnimatedIcon
            managers={rootScope.managers}
            docId={icon.kind === 'custom' ? icon.docId : undefined}
            emoji={icon.kind === 'emoji' ? icon.emoji : undefined}
            color={props.color ?? 'secondary-text-color'}
            size={props.size ?? 20}
            class="folder-tab-icon-emoji"
            dontAnimate={props.dontAnimate}
            onFail={() => icon.kind === 'custom' && setFailed(() => icon.docId)}
          />
        )}
      </Show>
    </span>
  );
}
