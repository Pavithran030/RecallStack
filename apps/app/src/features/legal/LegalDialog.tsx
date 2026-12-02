import { useEffect, useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Divider from '@mui/material/Divider';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import Tab from '@mui/material/Tab';
import Tabs from '@mui/material/Tabs';
import Typography from '@mui/material/Typography';
import CloseIcon from '@mui/icons-material/Close';
import GavelOutlinedIcon from '@mui/icons-material/GavelOutlined';
import PrivacyTipOutlinedIcon from '@mui/icons-material/PrivacyTipOutlined';
import VerifiedUserOutlinedIcon from '@mui/icons-material/VerifiedUserOutlined';
import { RECALLSTACK_LEGAL_DOCS, type LegalBundle } from '@recallstack/shared';
import type { ApiClient } from '../../data/api-client.js';

export type LegalTabId = 'terms' | 'privacy' | 'verification';

export function LegalDialog({
  open,
  initialTab = 'terms',
  api,
  onClose,
}: {
  open: boolean;
  initialTab?: LegalTabId;
  api: ApiClient;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<LegalTabId>(initialTab);
  const [bundle, setBundle] = useState<LegalBundle>(RECALLSTACK_LEGAL_DOCS);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab, open]);

  useEffect(() => {
    if (!open || !api.hasReachableEndpointConfig()) return;
    let active = true;
    void api
      .getLegalDocs()
      .then((res) => {
        if (active) setBundle(res);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [api, open]);

  const activeDoc =
    tab === 'privacy'
      ? bundle.privacyPolicy
      : tab === 'verification'
        ? bundle.apkVerificationNotice
        : bundle.termsOfService;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      maxWidth="md"
      fullWidth
      aria-labelledby="legal-dialog-title"
    >
      <DialogTitle
        id="legal-dialog-title"
        sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 2 }}
      >
        <Stack direction="row" spacing={1.25} sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
          <Typography variant="h2" component="span">
            Legal &amp; Trust Disclosures
          </Typography>
          <Chip size="small" variant="outlined" label={`Policy v${bundle.version}`} />
        </Stack>
        <IconButton aria-label="Close legal disclosures" onClick={onClose} edge="end">
          <CloseIcon />
        </IconButton>
      </DialogTitle>

      <Box sx={{ borderBottom: 1, borderColor: 'divider', px: 3 }}>
        <Tabs
          value={tab}
          onChange={(_, val: LegalTabId) => setTab(val)}
          variant="scrollable"
          scrollButtons="auto"
          aria-label="Legal document tabs"
        >
          <Tab value="terms" icon={<GavelOutlinedIcon />} iconPosition="start" label="Terms of Service" />
          <Tab value="privacy" icon={<PrivacyTipOutlinedIcon />} iconPosition="start" label="Privacy Policy" />
          <Tab
            value="verification"
            icon={<VerifiedUserOutlinedIcon />}
            iconPosition="start"
            label="APK Trust & Security"
          />
        </Tabs>
      </Box>

      <DialogContent dividers>
        <Stack spacing={2.25}>
          <Box>
            <Typography variant="h3">{activeDoc.title}</Typography>
            <Typography variant="caption" color="text.secondary">
              Effective {activeDoc.effectiveDate}
            </Typography>
          </Box>

          <Divider />

          {activeDoc.sections.map((section) => (
            <Box key={section.id}>
              <Typography variant="subtitle1" sx={{ fontWeight: 600, mb: 0.5 }}>
                {section.heading}
              </Typography>
              <Typography variant="body2" color="text.secondary" sx={{ lineHeight: 1.65 }}>
                {section.summary}
              </Typography>
            </Box>
          ))}

          <Divider />

          <Stack
            direction={{ xs: 'column', sm: 'row' }}
            spacing={1.5}
            sx={{ justifyContent: 'space-between', alignItems: { sm: 'center' } }}
          >
            <Typography variant="caption" color="text.secondary">
              Legal &amp; privacy inquiries: {bundle.contactEmail}
            </Typography>
            <Button
              size="small"
              href={bundle.repositoryUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              Inspect Source on GitHub
            </Button>
          </Stack>
        </Stack>
      </DialogContent>

      <DialogActions sx={{ px: 3, py: 1.75 }}>
        <Button variant="contained" onClick={onClose}>
          Close
        </Button>
      </DialogActions>
    </Dialog>
  );
}
