import {For} from 'solid-js';
import RadioFieldTsx from '@components/radioFieldTsx';
import Row from '@components/rowTsx';
import Section from '@components/section';
import {i18n, type LangPackKey} from '@lib/langPack';
import {folderTabsMode, useFolderTabsMode, type FolderTabsMode} from '@lib/vault/folderTabsMode';

const CHOICES: [FolderTabsMode, LangPackKey][] = [
  ['icon', 'Tele.FolderTabs.Icon'],
  ['iconName', 'Tele.FolderTabs.IconName'],
  ['name', 'Tele.FolderTabs.Name']
];

export default function FolderTabsSettings() {
  const mode = useFolderTabsMode();

  return (
    <Section name="Tele.FolderTabs">
      <form>
        <For each={CHOICES}>{([value, label]) => (
          <Row>
            <Row.RadioField>
              <RadioFieldTsx
                name="folder-tabs-mode"
                value={value}
                checked={mode() === value}
                onChange={(checked) => checked && folderTabsMode.set(value)}
              />
            </Row.RadioField>
            <Row.Title>{i18n(label)}</Row.Title>
          </Row>
        )}</For>
      </form>
    </Section>
  );
}
