import { formatDate, type DocumentDTO } from '@bottega/shared';
import { formatSize, openDocument } from '../lib/documents';
import { Group } from './Card';
import { ListRow } from './ListRow';

export function DocumentList({ documents }: { documents: DocumentDTO[] }) {
  return (
    <>
      <Group>
        {documents.map((d, i) => (
          <ListRow
            key={d.id}
            title={d.title}
            subtitle={d.kindLabel}
            meta={`${formatDate(d.issuedAt)}, PDF ${formatSize(d.sizeBytes)}`}
            accessibilityHint="Apre il documento"
            onPress={() => openDocument(d.id)}
            last={i === documents.length - 1}
          />
        ))}
      </Group>
    </>
  );
}
