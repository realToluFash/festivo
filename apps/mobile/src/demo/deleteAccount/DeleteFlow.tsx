import type { OwnedOrganisation } from '@soirely/api-client';
import { router } from 'expo-router';
import { type RefObject, useEffect, useRef, useState } from 'react';
import { Linking, StyleSheet, View, type ViewInstance } from 'react-native';

import { DeleteStep, type DrawnStep, OrganisationRow } from '../../components/DeleteAccount.tsx';
import type { ScreenReaderTarget } from '../../components/screenReaderFocus.ts';
import { Line, RowList, RowShapes, SectionFailed } from '../../components/Summary.tsx';
import { tokens } from '../../theme/tokens.ts';
import { OnlyOwnerDelete, TransferFirst } from './DeleteOrganisation.tsx';
import {
  APPLE_STEPS,
  type Act,
  type Flow,
  type Owned,
  type View as Step,
  W,
  goesWith,
  keepsTyped,
  receiptOf,
  sorted,
  viewOf,
} from './deleteAccountModel.ts';
import type { Deletion } from './useDeletion.ts';

export { DeleteSection } from '../../components/DeleteAccount.tsx';
export { DeleteWay } from '../../components/DeleteWay.tsx';

/** The product's own steps over the page they were opened from, on the demo's sample accounts. */
export function DeleteFlow({
  deletion,
  opener,
}: {
  deletion: Deletion;
  opener: RefObject<ScreenReaderTarget | null>;
}) {
  const { flow, act, turn } = deletion;
  const [told, setTold] = useState<string | null>(null);
  const at = flow?.step.at;
  const receipt = flow == null ? 'receipt' : receiptOf(flow.who);

  useEffect(() => {
    if (at === 'receipt') router.replace(`/demo/delete-account?state=${receipt}`);
  }, [at, receipt]);

  if (flow == null || at === 'receipt') return null;
  const view = viewOf(flow);

  return (
    <DeleteStep<Act>
      step={drawnOf(flow, view, () =>
        setTold('Demo: the Privacy notice opens in the browser, at How long we keep it.'),
      )}
      turn={turn}
      opener={opener}
      onAct={act}
      onProvider={() => act('continue')}
      onKeep={() => act('keep')}
      keepsTyped={keepsTyped}
      toast={told == null ? null : { words: told, onClose: () => setTold(null) }}
      organisations={
        at === 'orgs' ? <Organisations deletion={deletion} flow={flow} view={view} /> : null
      }
    />
  );
}

export function drawnOf(flow: Flow, view: Step, onPrivacy: () => void): DrawnStep<Act> {
  const { link, provider, verb } = view;

  return {
    ...view,
    at: flow.step.at,
    link:
      link == null
        ? null
        : {
            words: `${link.before} ${link.label}.`,
            to: link.to,
            onPress:
              link.to === 'privacy'
                ? onPrivacy
                : () => void Linking.openURL(APPLE_STEPS).catch(() => undefined),
          },
    providers: provider == null ? [] : [provider],
    verb: verb?.label ?? null,
    busy: verb?.busy === true,
  };
}

const DONE = { Transferred: 'transferred', Deleted: 'deleted' } as const;

function ownedOf({ id, name, held, heir, done }: Owned): OwnedOrganisation {
  const [events, guests, members] = held;

  return {
    id,
    name,
    events,
    guests,
    members,
    canTransfer: heir,
    done: done == null ? null : DONE[done],
  };
}

function Organisations({ deletion, flow, view }: { deletion: Deletion; flow: Flow; view: Step }) {
  const { step } = flow;
  const [open, setOpen] = useState<{ org: Owned; which: 'transfer' | 'delete' } | null>(null);
  const opener = useRef<ViewInstance>(null);
  if (step.at !== 'orgs') return null;
  if (step.load === 'loading') return <RowShapes count={2} words={W.loading} />;
  if (step.load === 'failed')
    return (
      <SectionFailed
        title={view.title}
        line={W.loadFailed}
        onRetry={() => deletion.setFlow({ ...flow, step: { ...step, load: 'loading' } })}
        testID="delete.orgs.failed"
      />
    );

  const settle = (how: 'Transferred' | 'Deleted') => {
    if (open != null) deletion.setFlow(sorted(flow, open.org.id, how));
    setOpen(null);
  };

  return (
    <View ref={opener} style={styles.stack}>
      {view.lines.map((line) => (
        <Line key={line} text={line} />
      ))}
      <RowList
        items={flow.owned.map((org) => ({
          key: org.id,
          row: (
            <OrganisationRow
              org={ownedOf(org)}
              missed={step.missed === org.id ? deletion.turn : null}
              onTransfer={() => setOpen({ org, which: 'transfer' })}
              onDelete={() => setOpen({ org, which: 'delete' })}
            />
          ),
        }))}
      />
      {open?.which === 'transfer' && (
        <TransferFirst
          open
          organisation={open.org.name}
          opener={opener}
          onClose={() => setOpen(null)}
          onTransferred={() => settle('Transferred')}
        />
      )}
      {open?.which === 'delete' && (
        <OnlyOwnerDelete
          open
          organisation={open.org.name}
          goes={goesWith(open.org)}
          opener={opener}
          onClose={() => setOpen(null)}
          onDeleted={() => settle('Deleted')}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({ stack: { gap: tokens.spaceMd } });
