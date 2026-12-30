import { createElement, useState } from 'react';
import type { IssueContextViewProps } from '../../src/frontend/issue-context/IssueContextView';

interface ForgeNode {
  type: string;
  props: Record<string, unknown>;
  children: ForgeNode[];
}

const noop = () => undefined;

const baseProps: IssueContextViewProps = {
  elapsedTime: '00:00:00',
  isManagingConnection: false,
  isManualEntryPending: false,
  isPersonalConnectionPending: false,
  isTimerActionPending: false,
  onConnectionBack: noop,
  onCustomerChange: noop,
  onManageConnection: noop,
  onCreateManualEntry: noop,
  onManualBillableChange: noop,
  onManualDateChange: noop,
  onManualDescriptionChange: noop,
  onManualEndTimeChange: noop,
  onManualStartTimeChange: noop,
  onPersonalApiTokenChange: noop,
  onResetPersonalToken: noop,
  onSavePersonalToken: noop,
  onStart: noop,
  onStop: noop,
  personalApiToken: '',
  manualBillable: true,
  manualDate: '2026-08-30',
  manualDescription: '[KJ-142] Implement Jira/Kimai synchronization',
  manualEndTime: '10:30',
  manualStartTime: '09:00',
  manualTotalDuration: '01:30:00',
  selectedKimaiCustomerId: 21,
  state: {
    configured: true,
    personalTokenConfigured: true,
    connectedKimaiUser: 'documentation-user',
    customers: [{ id: 21, name: 'Acme Studio' }],
    defaultKimaiCustomerId: 21,
    target: {
      status: 'existing',
      kimaiCustomerId: 21,
      projectId: 301,
      activityId: 402,
      projectName: 'KJ - Kimai for Jira',
      activityName: '[KJ-142] Implement Jira/Kimai synchronization',
    },
  },
};

interface BridgeData {
  forgeDoc?: ForgeNode;
  functionKey?: string;
  payload?: Record<string, unknown>;
}

let forgeDocument: ForgeNode | undefined;
let invocations: BridgeData[] = [];

const resolverAnswers: Record<string, unknown> = {
  getIssueTimerState: baseProps.state,
  createManualTimeEntry: { ok: true, timesheet: { id: 1 } },
};

// @forge/react sends each committed document over the Forge bridge, and
// @forge/bridge uses the same bridge for the context and resolver calls.
const bridge = {
  callBridge(command: string, data: BridgeData = {}): unknown {
    if (command === 'reconcile') forgeDocument = data.forgeDoc;
    if (command === 'getContext') return { extension: { issue: { key: 'KJ-142' } } };
    if (command === 'invoke') {
      invocations.push(data);
      return resolverAnswers[String(data.functionKey)];
    }
    return undefined;
  },
};
Object.assign(globalThis, { __bridge: bridge, self: { __bridge: bridge }, IS_REACT_ACT_ENVIRONMENT: false });

async function settle(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

async function renderView(overrides: Partial<IssueContextViewProps> = {}) {
  // Loaded here because @forge/bridge needs the bridge above to exist first.
  const { default: forgeReconciler } = await import('@forge/react');
  const { IssueContextView } = await import('../../src/frontend/issue-context/IssueContextView');
  let setOverrides: (next: Partial<IssueContextViewProps>) => void = noop;
  const Host = () => {
    const [current, setCurrent] = useState(overrides);
    setOverrides = setCurrent;
    return createElement(IssueContextView, { ...baseProps, ...current });
  };
  forgeReconciler.render(createElement(Host));
  await settle();
  return async (next: Partial<IssueContextViewProps>) => {
    setOverrides(next);
    await settle();
  };
}

function findAll(matches: (node: ForgeNode) => boolean, node = forgeDocument): ForgeNode[] {
  if (!node) return [];
  return [...(matches(node) ? [node] : []), ...node.children.flatMap((child) => findAll(matches, child))];
}

function findOne(matches: (node: ForgeNode) => boolean, node = forgeDocument): ForgeNode {
  const found = findAll(matches, node);
  expect(found).toHaveLength(1);
  return found[0];
}

function readText(node: ForgeNode): string {
  return node.type === 'String' ? String(node.props.text) : node.children.map(readText).join('');
}

// Forge prefixes every field id with an app id.
const field = (id: string) => findOne((node) => node.type === 'Textfield' && String(node.props.id).endsWith(id));
const errorTexts = () => findAll((node) => node.type === 'ErrorMessage').map(readText);

async function fire(id: string, handler: 'onBlur' | 'onFocus'): Promise<void> {
  (field(id).props[handler] as () => void)();
  await settle();
}

beforeEach(() => {
  forgeDocument = undefined;
  invocations = [];
});

describe('IssueContextView manual time fields', () => {
  it.each([
    ['manual-start-time', '09:00'],
    ['manual-end-time', '10:30'],
  ])('renders %s as an uncontrolled text field', async (id, initialTime) => {
    await renderView();
    const { props } = field(id);
    expect(props.type).toBe('text');
    expect(props.defaultValue).toBe(initialTime);
    expect(props.value).toBeUndefined();
    expect(props.maxLength).toBeUndefined();
  });

  it.each([
    ['manual-start-time', 'manualStartTime', '09:00'],
    ['manual-end-time', 'manualEndTime', '10:30'],
  ])('keeps the initial default of %s while the user types', async (id, prop, initialTime) => {
    const rerender = await renderView();
    for (const typed of ['133', '1330']) {
      await rerender({ [prop]: typed });
      expect(field(id).props.defaultValue).toBe(initialTime);
      expect(field(id).props.value).toBeUndefined();
    }
  });

  it.each([
    ['manual-start-time', { manualStartTime: '14:75' }, 'Enter the start time as 13:30 or 1330.'],
    ['manual-end-time', { manualEndTime: '14:75' }, 'Enter the end time as 13:30 or 1330.'],
  ])('blocks saving and explains an invalid %s after blur', async (id, overrides, message) => {
    await renderView(overrides);
    const tooltip = findOne((node) => node.type === 'Tooltip' && readText(node) === 'Add time');
    expect(tooltip.props.content).toBe(message);
    expect(findOne((node) => node.type === 'LoadingButton', tooltip).props.isDisabled).toBe(true);
    expect(errorTexts()).toEqual([]);

    await fire(id, 'onBlur');
    expect(errorTexts()).toEqual([message]);

    await fire(id, 'onFocus');
    expect(errorTexts()).toEqual([]);
  });
});

describe('issue context app', () => {
  it('saves typed times in the normalized form', async () => {
    // The entry point renders the app when it is imported.
    await import('../../src/frontend/issue-context/index');
    for (let attempt = 0; attempt < 50 && findAll((node) => node.type === 'Textfield').length === 0; attempt += 1) {
      await settle();
    }

    for (const [id, typed] of [['manual-start-time', '1330'], ['manual-end-time', '1500']]) {
      (field(id).props.onChange as (event: unknown) => void)({ target: { value: typed } });
      await settle();
    }
    const button = findOne((node) => node.type === 'LoadingButton' && readText(node) === 'Add time');
    expect(button.props.isDisabled).toBe(false);
    (button.props.onClick as () => void)();
    await settle();

    const saves = invocations.filter(({ functionKey }) => functionKey === 'createManualTimeEntry');
    expect(saves).toHaveLength(1);
    expect(saves[0].payload).toMatchObject({ startTime: '13:30', endTime: '15:00', duration: '01:30:00' });
  });
});
