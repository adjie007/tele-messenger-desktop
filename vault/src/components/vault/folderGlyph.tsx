import classNames from '@helpers/string/classNames';
import type {FolderIconKey} from '@lib/vault/folderIcons';
import {FOLDER_ICON_PATHS} from '@lib/vault/folderIconPaths';

export default function FolderGlyph(props: {icon: FolderIconKey, class?: string}) {
  return (
    <svg class={classNames('folder-glyph', props.class)} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d={FOLDER_ICON_PATHS[props.icon]} />
    </svg>
  );
}
