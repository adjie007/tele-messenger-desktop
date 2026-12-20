import {createSignal, For, onCleanup, Show} from 'solid-js';
import {getCurrentAccount} from '@lib/accounts/getCurrentAccount';
import {i18n} from '@lib/langPack';
import {hotReloadGuard} from '@lib/solidjs/hotReloadGuardProvider';
import {useHotReloadGuard} from '@lib/solidjs/hotReloadGuard';
import {vault} from '@lib/vault/vault';
import {hiddenChats} from '@lib/vault/hiddenChatsApp';
import {captureGuard} from '@lib/vault/captureApp';
import showVaultPinPopup from '@components/vault/popupVaultPin';
import Section from '@components/section';
import {useSuperTab} from '@components/solidJsTabs/superTabProvider';

const VaultChats = () => {
  const [tab] = useSuperTab();
  const {Row, toastNew, AvatarNewTsx, PeerTitleTsx} = useHotReloadGuard();
  const account = getCurrentAccount();

  const releaseCapture = captureGuard.hold();
  onCleanup(releaseCapture);

  const [peerIds, setPeerIds] = createSignal<PeerId[]>([]);
  const [ready, setReady] = createSignal(false);

  const onChange = () => setPeerIds(hiddenChats.list());
  hiddenChats.addEventListener('change', onChange);
  onCleanup(() => hiddenChats.removeEventListener('change', onChange));

  const onVaultChange = async(changed: number) => {
    if(changed === account && await vault.status(account) !== 'unlocked') tab.close();
  };
  vault.addEventListener('change', onVaultChange);
  onCleanup(() => vault.removeEventListener('change', onVaultChange));

  // The list is shown only after the PIN; leaving the prompt leaves the page.
  (async() => {
    if(await vault.status(account) !== 'unlocked' && !await showVaultPinPopup({mode: 'enter'})) {
      tab.close();
      return;
    }

    setPeerIds(hiddenChats.list());
    setReady(true);
  })();

  const open = (peerId: PeerId) => {
    tab.close();
    setTimeout(() => void hotReloadGuard.appImManager.setPeer({peerId}), 0);
  };

  const showAgain = async(peerId: PeerId) => {
    try {
      await hiddenChats.unhide(peerId);
    } catch{
      toastNew({langPackKey: 'Error.AnError'});
    }
  };

  return (
    <Show when={ready()}>
      <Show when={peerIds().length} fallback={<Section caption="Vault.Chats.Empty" />}>
        <Section>
          <For each={peerIds()}>
            {(peerId) => (
              <Row clickable={() => open(peerId)}>
                <Row.Media size="abitbigger">
                  <AvatarNewTsx peerId={peerId} size={48} />
                </Row.Media>
                <Row.Title><PeerTitleTsx peerId={peerId} /></Row.Title>
                <Row.RightContent>
                  <button
                    class="btn-primary btn-transparent text-bold"
                    onClick={(e) => {
                      e.stopPropagation();
                      void showAgain(peerId);
                    }}
                  >
                    {i18n('Vault.ShowAgain')}
                  </button>
                </Row.RightContent>
              </Row>
            )}
          </For>
        </Section>
      </Show>
    </Show>
  );
};

export default VaultChats;
