import { useEffect, useState } from 'react';
import Chip from '@mui/material/Chip';
import List from '@mui/material/List';
import ListItem from '@mui/material/ListItem';
import ListItemButton from '@mui/material/ListItemButton';
import ListItemText from '@mui/material/ListItemText';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import type { RecallItem } from '@recallstack/shared';
import { useRecall } from '../../app/RecallProvider.js';
import { getLocalRelatedItems } from '../../data/local-query.js';
import { usePlatform } from '../../platform/index.js';

export function RelatedSidebar({
  item,
  onSelect,
}: {
  item: RecallItem;
  onSelect: (id: string) => void;
}) {
  const { items, user, api } = useRecall();
  const platform = usePlatform();
  const localRelated = getLocalRelatedItems(items, item.id, 5);
  const [remoteRelated, setRemoteRelated] = useState<RecallItem[] | null>(null);

  useEffect(() => {
    let active = true;
    setRemoteRelated(null);

    if (!user || item.private || item.syncState === 'pending') {
      return;
    }

    void platform.network.isOnline().then((online) => {
      if (!active || !online) return;
      void api
        .getRelated(item.id)
        .then((res) => {
          if (active && res.length > 0) setRemoteRelated(res);
        })
        .catch(() => undefined);
    });

    return () => {
      active = false;
    };
  }, [api, item.id, item.private, item.syncState, platform, user]);

  const related = remoteRelated ?? localRelated;

  return (
    <Paper sx={{ p: 2 }}>
      <Stack spacing={1.5}>
        <Typography variant="h3">Related Items</Typography>
        {related.length === 0 ? (
          <Typography variant="body2" color="text.secondary">
            {item.private
              ? 'Private items remain isolated from remote semantic links.'
              : 'Add shared #tags or related technical notes to connect items.'}
          </Typography>
        ) : (
          <List dense disablePadding>
            {related.map((rel) => (
              <ListItem key={rel.id} disablePadding>
                <ListItemButton
                  onClick={() => onSelect(rel.id)}
                  sx={{ borderRadius: 1, px: 1 }}
                >
                  <ListItemText
                    primary={rel.title}
                    secondary={
                      <Stack direction="row" spacing={0.5} sx={{ mt: 0.5, flexWrap: 'wrap' }}>
                        <Chip size="small" label={rel.type === 'hint' ? 'Hint' : 'Note'} variant="outlined" />
                        {rel.tags.slice(0, 2).map((t) => (
                          <Chip key={t} size="small" label={`#${t}`} />
                        ))}
                      </Stack>
                    }
                    slotProps={{ secondary: { component: 'div' } }}
                  />
                </ListItemButton>
              </ListItem>
            ))}
          </List>
        )}
      </Stack>
    </Paper>
  );
}
