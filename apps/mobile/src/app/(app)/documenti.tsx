import { DOCUMENT_KINDS, DOCUMENT_KIND_LABELS } from '@bottega/shared';
import { useDocuments } from '../../lib/data';
import { DocumentList, Empty, ErrorNote, Loading, Screen, Section, Txt } from '../../ui';

export default function Documenti() {
  const q = useDocuments();
  const docs = q.data ?? [];
  return (
    <Screen onRefresh={() => q.refetch()} refreshing={q.isRefetching}>
      <Txt tone="secondary">Ogni documento si apre con un link personale valido pochi minuti.</Txt>
      {q.isPending ? <Loading /> : null}
      {q.error ? <ErrorNote error={q.error} onRetry={() => q.refetch()} /> : null}
      {q.data && !docs.length ? <Empty text="Ricevute, garanzie e contratti compariranno qui dopo la prima riparazione o il primo piano." /> : null}
      {DOCUMENT_KINDS.map((kind) => {
        const list = docs.filter((d) => d.kind === kind);
        return list.length ? (
          <Section key={kind} title={DOCUMENT_KIND_LABELS[kind]}>
            <DocumentList documents={list} />
          </Section>
        ) : null;
      })}
    </Screen>
  );
}
