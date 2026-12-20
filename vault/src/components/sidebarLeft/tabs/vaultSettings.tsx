import {createSignal, onCleanup, Show} from 'solid-js';
import {getCurrentAccount} from '@lib/accounts/getCurrentAccount';
import {i18n} from '@lib/langPack';
import {useHotReloadGuard} from '@lib/solidjs/hotReloadGuard';
import {VaultStatus, vault} from '@lib/vault/vault';
import {hideAllTab} from '@lib/vault/hideAllTab';
import showVaultPinPopup from '@components/vault/popupVaultPin';
import Section from '@components/section';
import ripple from '@components/ripple';
import {keepMe} from '@helpers/keepMe';
import {useSuperTab} from '@components/solidJsTabs/superTabProvider';
import InlineSelect from '@components/sidebarLeft/tabs/passcodeLock/inlineSelect';
import commonStyles from '@components/sidebarLeft/tabs/passcodeLock/common.module.scss';

keepMe(ripple);

type AutoLock = 0 | 60000 | 300000 | 900000;
type NotifyMode = 'silent' | 'masked' | 'normal';

const CAPTURE_OPTIONS: {value: boolean, label: () => ReturnType<typeof i18n>}[] = [
  {value: true, label: () => i18n('PasscodeLock.Item.On')},
  {value: false, label: () => i18n('PasscodeLock.Item.Off')}
];

const NOTIFY_OPTIONS: {value: NotifyMode, label: () => ReturnType<typeof i18n>}[] = [
  {value: 'silent', label: () => i18n('Vault.Notify.Silent')},
  {value: 'masked', label: () => i18n('Vault.Notify.Masked')},
  {value: 'normal', label: () => i18n('Vault.Notify.Normal')}
];

const AUTO_LOCK_OPTIONS: {value: AutoLock, label: () => ReturnType<typeof i18n>}[] = [
  {value: 0, label: () => i18n('Vault.AutoLock.Immediately')},
  {value: 60000, label: () => i18n('MinutesShort', [1])},
  {value: 300000, label: () => i18n('MinutesShort', [5])},
  {value: 900000, label: () => i18n('MinutesShort', [15])}
];

const VaultSettings = () => {
  const [tab] = useSuperTab();
  const {Row, confirmationPopup, toastNew} = useHotReloadGuard();
  const account = getCurrentAccount();

  const [status, setStatus] = createSignal<VaultStatus>();
  const [autoLock, setAutoLock] = createSignal<AutoLock>(60000);
  const [rowEl, setRowEl] = createSignal<HTMLElement>();
  const [selectOpen, setSelectOpen] = createSignal(false);
  const [notifyMode, setNotifyMode] = createSignal<NotifyMode>('silent');
  const [notifyRowEl, setNotifyRowEl] = createSignal<HTMLElement>();
  const [notifyOpen, setNotifyOpen] = createSignal(false);
  const [helloAvailable, setHelloAvailable] = createSignal(false);
  const [hello, setHello] = createSignal(false);
  const [helloRowEl, setHelloRowEl] = createSignal<HTMLElement>();
  const [helloOpen, setHelloOpen] = createSignal(false);
  const [capture, setCapture] = createSignal(true);
  const [captureRowEl, setCaptureRowEl] = createSignal<HTMLElement>();
  const [captureOpen, setCaptureOpen] = createSignal(false);
  const [hideAll, setHideAll] = createSignal(hideAllTab.isEnabled());
  const [hideAllRowEl, setHideAllRowEl] = createSignal<HTMLElement>();
  const [hideAllOpen, setHideAllOpen] = createSignal(false);

  const onHideAllChange = (enabled: boolean) => setHideAll(enabled);
  hideAllTab.addEventListener('change', onHideAllChange);
  onCleanup(() => hideAllTab.removeEventListener('change', onHideAllChange));

  const refresh = async() => {
    const value = await vault.status(account);
    if(value === 'unlocked') {
      const settings = await vault.getSettings(account);
      setAutoLock(settings.autoLockMs);
      setNotifyMode(settings.notifyMode);
      setCapture(settings.captureProtection);
      setHello(settings.helloEnabled);
      setHelloAvailable(await vault.helloAvailable());
    }

    setStatus(value);
  };

  const onChange = (changed: number) => changed === account && refresh();
  vault.addEventListener('change', onChange);
  onCleanup(() => vault.removeEventListener('change', onChange));

  // Nothing about the vault is shown before the PIN: a locked vault asks first, and leaving the prompt leaves the page.
  (async() => {
    if(await vault.status(account) === 'locked' && !await showVaultPinPopup({mode: 'enter'})) {
      tab.close();
      return;
    }
    await refresh();
  })();

  const enable = () => showVaultPinPopup({mode: 'create'});
  const changePin = () => showVaultPinPopup({mode: 'change'});
  const reset = async() => {
    try {
      await confirmationPopup({
        title: i18n('Vault.Reset'),
        description: i18n('Vault.Reset.Description'),
        button: {text: i18n('Vault.Reset'), isDanger: true}
      });
    } catch{
      return;
    }
    if(status() === 'unreadable') await vault.reset(account, undefined).catch((err) => console.error('vault reset failed', (err as Error).message));
    else await showVaultPinPopup({mode: 'reset'});
  };
  const unlock = async() => {
    if(await showVaultPinPopup({mode: 'enter'})) await refresh();
  };
  const changeNotifyMode = async(value: NotifyMode) => {
    const previous = notifyMode();
    setNotifyMode(value);
    try {
      await vault.setSettings(account, {notifyMode: value});
    } catch{
      setNotifyMode(previous);
      await refresh();
      if(status() === 'locked') await unlock();
    }
  };
  const changeHello = async(value: boolean) => {
    const previous = hello();
    setHello(value);
    try {
      await vault.setSettings(account, {helloEnabled: value});
    } catch{
      setHello(previous);
      await refresh();
      if(status() === 'locked') await unlock();
    }
  };
  const changeCapture = async(value: boolean) => {
    const previous = capture();
    setCapture(value);
    try {
      await vault.setSettings(account, {captureProtection: value});
    } catch{
      setCapture(previous);
      await refresh();
      if(status() === 'locked') await unlock();
    }
  };
  const setLockTime = async(value: AutoLock) => {
    const previous = autoLock();
    setAutoLock(value);
    try {
      await vault.setSettings(account, {autoLockMs: value});
    } catch{
      // The lock lapsed while the page was open: nothing is saved, so the row goes back and asks for the PIN.
      setAutoLock(previous);
      await refresh();
      if(status() === 'locked') await unlock();
    }
  };
  const changeHideAllTab = async(value: boolean) => {
    // Turning this off shows the All tab again: when the Vault has a PIN, that takes opening it first.
    if(!value) {
      const current = await vault.status(account);
      if(current !== 'disabled' && current !== 'unavailable' && !await showVaultPinPopup({mode: 'enter'})) {
        return;
      }
    }

    try {
      hideAllTab.setEnabled(value);
    } catch(err) {
      console.error('hide all tab change failed', (err as Error).message);
      setHideAll(hideAllTab.isEnabled());
      toastNew({langPackKey: 'Error.AnError'});
    }
  };

  const hideAllRow = () => (
    <Row ref={setHideAllRowEl} clickable={() => setHideAllOpen(true)}>
      <Row.Title>{i18n('Vault.HideAllTab')}</Row.Title>
      <Row.RightContent>
        <InlineSelect
          value={hideAll()}
          options={CAPTURE_OPTIONS}
          onChange={changeHideAllTab}
          isOpen={hideAllOpen()}
          onClose={() => setHideAllOpen(false)}
          parent={hideAllRowEl()}
        />
      </Row.RightContent>
    </Row>
  );

  return (
    <Show when={status()}>
      <Show when={status() === 'unavailable'}>
        <Section caption="Vault.Unavailable" />
      </Show>
      <Show when={status() === 'disabled'}>
        <Section caption="Vault.Description">
          <div class={commonStyles.AdditionalPadding}>
            <button use:ripple class="btn-primary btn-color-primary btn-large" onClick={enable}>
              {i18n('Vault.Enable')}
            </button>
          </div>
        </Section>
        <Section>
          {hideAllRow()}
        </Section>
      </Show>
      <Show when={status() === 'unreadable'}>
        <Section caption="Vault.Unreadable">
          <Row clickable={reset}>
            <Row.Icon icon="delete" />
            <Row.Title>{i18n('Vault.Reset')}</Row.Title>
          </Row>
        </Section>
      </Show>
      <Show when={status() === 'locked'}>
        <Section caption="Vault.Description">
          <Row clickable={unlock}>
            <Row.Icon icon="lock" />
            <Row.Title>{i18n('Vault.Pin.Enter')}</Row.Title>
          </Row>
        </Section>
      </Show>
      <Show when={status() === 'unlocked'}>
        <Section caption="Vault.Description">
          <Row clickable={changePin}>
            <Row.Icon icon="key_filled" />
            <Row.Title>{i18n('Vault.ChangePin')}</Row.Title>
          </Row>
          <Row ref={setRowEl} clickable={() => setSelectOpen(true)}>
            <Row.Title>{i18n('Vault.AutoLock')}</Row.Title>
            <Row.RightContent>
              <InlineSelect
                value={autoLock()}
                options={AUTO_LOCK_OPTIONS}
                onChange={setLockTime}
                isOpen={selectOpen()}
                onClose={() => setSelectOpen(false)}
                parent={rowEl()}
              />
            </Row.RightContent>
          </Row>
          <Row ref={setNotifyRowEl} clickable={() => setNotifyOpen(true)}>
            <Row.Title>{i18n('Vault.Notify')}</Row.Title>
            <Row.RightContent>
              <InlineSelect
                value={notifyMode()}
                options={NOTIFY_OPTIONS}
                onChange={changeNotifyMode}
                isOpen={notifyOpen()}
                onClose={() => setNotifyOpen(false)}
                parent={notifyRowEl()}
              />
            </Row.RightContent>
          </Row>
          {hideAllRow()}
          <Show when={helloAvailable()}>
            <Row ref={setHelloRowEl} clickable={() => setHelloOpen(true)}>
              <Row.Title>{i18n('Vault.Hello.Setting')}</Row.Title>
              <Row.RightContent>
                <InlineSelect
                  value={hello()}
                  options={CAPTURE_OPTIONS}
                  onChange={changeHello}
                  isOpen={helloOpen()}
                  onClose={() => setHelloOpen(false)}
                  parent={helloRowEl()}
                />
              </Row.RightContent>
            </Row>
          </Show>
          <Row ref={setCaptureRowEl} clickable={() => setCaptureOpen(true)}>
            <Row.Title>{i18n('Vault.Capture')}</Row.Title>
            <Row.RightContent>
              <InlineSelect
                value={capture()}
                options={CAPTURE_OPTIONS}
                onChange={changeCapture}
                isOpen={captureOpen()}
                onClose={() => setCaptureOpen(false)}
                parent={captureRowEl()}
              />
            </Row.RightContent>
          </Row>
          <Row clickable={reset}>
            <Row.Icon icon="delete" />
            <Row.Title>{i18n('Vault.Reset')}</Row.Title>
          </Row>
        </Section>
      </Show>
    </Show>
  );
};

export default VaultSettings;
