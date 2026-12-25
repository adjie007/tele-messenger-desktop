import {createRoot, createSignal} from 'solid-js';

export type UpdateStage = 'idle' | 'checking' | 'prompting' | 'installing';

// Apart from updaterApp, which Settings loads only on a click: the row shows a check or a download it did not start
const [updateStage, setUpdateStage] = createRoot(() => createSignal<UpdateStage>('idle'));

export {updateStage, setUpdateStage};
