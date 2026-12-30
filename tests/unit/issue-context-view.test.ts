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

let forgeDocument: ForgeNode | undefined;

// @forge/react sends each committed document over the Forge bridge.
const bridge = {
  callBridge(command: string, data?: { forgeDoc?: ForgeNode }) {
    if (command === 'reconcile') forgeDocument = data?.forgeDoc;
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
  });

  it('keeps the initial start time as the default while the user types', async () => {
    const rerender = await renderView();
    for (const typed of ['133', '1330']) {
      await rerender({ manualStartTime: typed });
      expect(field('manual-start-time').props.defaultValue).toBe('09:00');
      expect(field('manual-start-time').props.value).toBeUndefined();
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
