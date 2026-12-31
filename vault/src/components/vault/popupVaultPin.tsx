import PopupElement, {createPopup} from '@components/popups/indexTsx';
import PasswordInputField from '@components/passwordInputField';
import Section from '@components/section';
import {toastNew} from '@components/toast';
import deferredPromise from '@helpers/cancellablePromise';
import {getCurrentAccount} from '@lib/accounts/getCurrentAccount';
import {captureGuard} from '@lib/vault/captureApp';
import I18n, {i18n, LangPackKey} from '@lib/langPack';
import {createSignal, Show} from 'solid-js';
import {vault, HelloResult} from '@lib/vault/vault';
import {hotReloadGuard} from '@lib/solidjs/hotReloadGuardProvider';

import {isValidPin} from '@lib/vault/vaultLock';

export type VaultPinMode = 'create' | 'enter' | 'change' | 'reset';

const PIN_MAX = 8;

function createPinField(label: LangPackKey) {
  // The limit is set on the element: InputField's own maxLength shows a "(3)" counter that tells onlookers the PIN's length.
  const field = new PasswordInputField({label, name: 'vault-pin'});
  const input = field.input as HTMLInputElement;
  input.maxLength = PIN_MAX;
  input.inputMode = 'numeric';
  input.addEventListener('input', () => {
    const digits = input.value.replace(/\D/g, '');
    if(digits !== input.value) input.value = digits;
  });
  return field;
}

/** Resolves true once the PIN step succeeded (vault created, unlocked, PIN changed or vault reset). */
export default function showVaultPinPopup(options: {mode: VaultPinMode}): Promise<boolean> {
  const release = captureGuard.hold();
  try {
    return openVaultPinPopup(options).finally(release);
  } catch(err) {
    release();
    throw err;
  }
}

function openVaultPinPopup(options: {mode: VaultPinMode}): Promise<boolean> {
  const {mode} = options;
  const account = getCurrentAccount();
  const done = deferredPromise<boolean>();

  createPopup(() => {
    const current = mode === 'create' ? undefined : createPinField(mode === 'change' ? 'Vault.Pin.Current' : 'Vault.Pin.Enter');
    const next = mode === 'create' || mode === 'change' ? createPinField(mode === 'create' ? 'Vault.Pin.Create' : 'Vault.Pin.New') : undefined;
    const confirm = next && createPinField('Vault.Pin.Confirm');
    const fields = [current, next, confirm].filter(Boolean) as PasswordInputField[];

    const clearAll = () => fields.forEach((f) => {f.value = '';});

    // Emptying a field clears its error, so the message goes up after the fields are cleared.
    const showResult = async(field: PasswordInputField, result: 'wrong' | 'locked-out' | 'invalid') => {
      if(result === 'locked-out') field.setError('Vault.Pin.LockedOut', [await vault.getLockoutSeconds(account)]);
      else if(result === 'invalid') toastNew({langPackKey: 'Error.AnError'});
      else field.setError('Vault.Pin.Wrong');
    };

    const submit = async() => {
      if(current && !isValidPin(current.value)) {
        current.setError('Vault.Pin.Wrong');
        return false;
      }
      if(next) {
        if(!isValidPin(next.value)) {
          next.setError('Vault.Pin.Format');
          return false;
        }
        if(next.value !== confirm!.value) {
          confirm!.setError('Vault.Pin.Mismatch');
          return false;
        }
      }

      let ok = false;
      let failure: 'wrong' | 'locked-out' | 'invalid' | undefined;
      try {
        if(mode === 'create') {
          await vault.setup(account, next!.value);
          ok = true;
        } else if(mode === 'enter') {
          const result = await vault.unlock(account, current!.value);
          if(result === 'ok') ok = true;
          else failure = result;
        } else if(mode === 'change') {
          const result = await vault.changePin(account, current!.value, next!.value);
          if(result === 'ok') ok = true;
          else failure = result;
        } else {
          const result = await vault.reset(account, current!.value);
          if(result === 'ok') ok = true;
          else failure = result;
        }
      } catch(err) {
        console.error('vault pin step failed', (err as Error).message);
        failure = 'invalid';
      }

      clearAll();
      if(failure) await showResult((current ?? next)!, failure);
      if(!ok) return false;
      done.resolve(true);
    };

    // Windows Hello opens the vault, and is the way out of a forgotten PIN: both only where this computer has it.
    const [hello, setHello] = createSignal({available: false, unlock: false});
    if(mode === 'enter') {
      void (async() => {
        const available = await vault.helloAvailable();
        setHello({available, unlock: available && (await vault.getSettings(account)).helloEnabled});
      })().catch(() => {});
    }

    // One Windows prompt at a time: each footer button disables only itself while it waits.
    let helloBusy = false;
    const withHello = async(run: () => Promise<HelloResult>) => {
      if(helloBusy) return false;
      helloBusy = true;
      try {
        const result = await run();
        if(result !== 'ok') {
          toastNew({langPackKey: result === 'denied' ? 'Vault.Hello.Denied' : 'Vault.Hello.Unavailable'});
          return false;
        }
      } catch(err) {
        console.error('windows hello failed', (err as Error).message);
        toastNew({langPackKey: 'Error.AnError'});
        return false;
      } finally {
        helloBusy = false;
      }

      return true;
    };

    const useHello = async() => {
      if(!await withHello(() => vault.unlockWithHello(account, I18n.format('Vault.Hello.Prompt', true)))) return false;
      done.resolve(true);
    };

    // The vault is wiped, not recovered: ask first, as the Settings reset does.
    const forgot = async() => {
      try {
        await hotReloadGuard.confirmationPopup({
          title: i18n('Vault.Reset'),
          description: i18n('Vault.Reset.Description'),
          button: {text: i18n('Vault.Reset'), isDanger: true}
        });
      } catch{
        return false;
      }

      if(!await withHello(() => vault.resetWithHello(account, I18n.format('Vault.Hello.ResetPrompt', true)))) return false;
      toastNew({langPackKey: 'Vault.Reset.Done'});
      done.resolve(false);
    };

    const title: LangPackKey = mode === 'create' ? 'Vault.Pin.CreateTitle' : mode === 'change' ? 'Vault.ChangePin' : mode === 'reset' ? 'Vault.Reset' : 'Vault.Title';

    return (
      <PopupElement
        closable
        initialFocus={() => fields[0].input}
        onClose={() => {
          clearAll();
          done.resolve(false);
        }}
      >
        <PopupElement.Header>
          <PopupElement.CloseButton />
          <PopupElement.Title title={title} />
        </PopupElement.Header>
        <PopupElement.Body>
          <Section>
            {fields.map((f) => f.container)}
          </Section>
        </PopupElement.Body>
        <PopupElement.Footer>
          <PopupElement.FooterButton confirm langKey={mode === 'reset' ? 'Vault.Reset' : 'Next'} callback={submit} />
          <Show when={hello().unlock}>
            <PopupElement.FooterButton langKey="Vault.Hello.Use" callback={useHello} />
          </Show>
          <Show when={hello().available}>
            <PopupElement.FooterButton langKey="Vault.Pin.Forgot" callback={forgot} />
          </Show>
        </PopupElement.Footer>
      </PopupElement>
    );
  });

  return done;
}
