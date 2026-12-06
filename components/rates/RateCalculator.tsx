import { useEffect, useMemo, useState } from 'react';
import {
  View, Text, TextInput, StyleSheet, Pressable, Modal, ScrollView, KeyboardAvoidingView, Platform,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Colors } from '@/constants/Colors';
import { Type, ButtonSize } from '@/constants/Typography';
import { PlatformIcon } from '@/components/brand/PlatformIcon';
import { platformSpec } from '@/constants/platforms';
import { formatINR, formatINRFull } from '@/lib/format';
import {
  RATE_FORMATS, RATE_NICHES, USAGE_OPTIONS, EXCLUSIVITY_OPTIONS,
  estimateRate, parseCount, guessNiche, type RateFormat, type RateNetwork,
} from '@/constants/rates';

/** What the calculator can prefill from: the media kit's platforms and niche. */
export interface RateContext {
  platforms: { network: string; followers: string; avgViews: string }[];
  niche: string;
}

interface Props {
  visible: boolean;
  context: RateContext;
  /** Preselect a format, e.g. from a rate card row's label. */
  initialFormatId?: string;
  /** Label of the button that copies the figure in, before the amount. */
  useLabel?: string;
  onUse: (amount: number, format: RateFormat) => void;
  onClose: () => void;
}

/**
 * Suggests a price range for one collab. Opened from the media kit rate card
 * and from a deal's value field; "Use" copies the middle of the range in.
 */
export function RateCalculator({
  visible, context, initialFormatId, useLabel = 'Use', onUse, onClose,
}: Props) {
  const [formatId, setFormatId] = useState(RATE_FORMATS[0].id);
  const [views, setViews] = useState('');
  const [followers, setFollowers] = useState('');
  const [nicheId, setNicheId] = useState(() => guessNiche(context.niche).id);
  const [usageId, setUsageId] = useState(USAGE_OPTIONS[0].id);
  const [exclusivityId, setExclusivityId] = useState(EXCLUSIVITY_OPTIONS[0].id);

  const format = RATE_FORMATS.find((f) => f.id === formatId) ?? RATE_FORMATS[0];

  // Audience numbers come from the media kit row for the same network.
  function fillAudience(network: RateNetwork) {
    const p = context.platforms.find((x) => x.network === network);
    setViews(p?.avgViews ?? '');
    setFollowers(p?.followers ?? '');
  }

  // Each opening starts from the creator's own numbers, not the last session's.
  useEffect(() => {
    if (!visible) return;
    const start = RATE_FORMATS.find((f) => f.id === initialFormatId) ?? defaultFormat(context);
    setFormatId(start.id);
    fillAudience(start.network);
    setNicheId(guessNiche(context.niche).id);
    setUsageId(USAGE_OPTIONS[0].id);
    setExclusivityId(EXCLUSIVITY_OPTIONS[0].id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  function pickFormat(next: RateFormat) {
    if (next.network !== format.network) fillAudience(next.network);
    setFormatId(next.id);
  }

  const estimate = useMemo(
    () => estimateRate({
      formatId, avgViews: parseCount(views), followers: parseCount(followers),
      nicheId, usageId, exclusivityId,
    }),
    [formatId, views, followers, nicheId, usageId, exclusivityId],
  );

  const audienceLabel = platformSpec(format.network)?.audience ?? 'Followers';
  const niche = RATE_NICHES.find((n) => n.id === nicheId);

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaProvider>
        <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
          <View style={styles.header}>
            <View style={styles.iconButton} />
            <Text style={styles.heading}>Rate calculator</Text>
            <Pressable onPress={onClose} hitSlop={10} style={styles.iconButton} accessibilityLabel="Close">
              <Ionicons name="close" size={22} color={Colors.onSurface} />
            </Pressable>
          </View>

          <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
            <ScrollView
              contentContainerStyle={styles.body}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
            >
              <View style={styles.result}>
                <Text style={styles.resultLabel}>Estimated rate</Text>
                {estimate ? (
                  <>
                    <Text style={styles.resultRange}>
                      ₹{formatINRFull(estimate.low)} to ₹{formatINRFull(estimate.high)}
                    </Text>
                    <Text style={styles.resultBasis}>
                      {format.label} · {formatINR(estimate.views)} views
                      {estimate.viewsFromFollowers ? ' (guessed from followers)' : ''} · {niche?.label}
                    </Text>
                  </>
                ) : (
                  <Text style={styles.resultEmpty}>
                    Add your average views or {audienceLabel.toLowerCase()} to see an estimate.
                  </Text>
                )}
              </View>

              <Group label="Format">
                <View style={styles.chips}>
                  {RATE_FORMATS.map((f) => {
                    const on = f.id === formatId;
                    return (
                      <Pressable key={f.id} onPress={() => pickFormat(f)} style={[styles.chip, on && styles.chipOn]}>
                        <PlatformIcon
                          platform={f.network}
                          size={13}
                          color={on ? Colors.primary : Colors.onSurfaceVariant}
                        />
                        <Text style={[styles.chipText, on && styles.chipTextOn]}>{f.short}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              </Group>

              <View style={styles.row}>
                <View style={styles.flex}>
                  <Group label="Average views">
                    <TextInput value={views} onChangeText={setViews} placeholder="45K"
                      placeholderTextColor="rgba(193, 198, 215, 0.4)" autoCapitalize="none"
                      autoCorrect={false} style={styles.input} />
                  </Group>
                </View>
                <View style={styles.flex}>
                  <Group label={audienceLabel}>
                    <TextInput value={followers} onChangeText={setFollowers} placeholder="128K"
                      placeholderTextColor="rgba(193, 198, 215, 0.4)" autoCapitalize="none"
                      autoCorrect={false} style={styles.input} />
                  </Group>
                </View>
              </View>

              <Group label="Niche">
                <Chips options={RATE_NICHES} value={nicheId} onChange={setNicheId} />
              </Group>

              <Group label="Usage rights">
                <Chips options={USAGE_OPTIONS} value={usageId} onChange={setUsageId} />
              </Group>

              <Group label="Exclusivity">
                <Chips options={EXCLUSIVITY_OPTIONS} value={exclusivityId} onChange={setExclusivityId} />
              </Group>

              <Text style={styles.note}>
                An estimate from typical rates for Indian creators with your views and niche.
                Strong engagement, a tight deadline or extra revisions can justify more.
              </Text>
            </ScrollView>

            <View style={styles.footer}>
              <Pressable
                onPress={() => estimate && onUse(estimate.suggested, format)}
                disabled={!estimate}
                style={[styles.submit, !estimate && styles.submitDisabled]}
              >
                <LinearGradient
                  colors={[Colors.action, Colors.actionDim]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 0, y: 1 }}
                  style={styles.submitBg}
                >
                  <Text style={styles.submitText}>
                    {estimate ? `${useLabel} ₹${formatINRFull(estimate.suggested)}` : useLabel}
                  </Text>
                </LinearGradient>
              </Pressable>
            </View>
          </KeyboardAvoidingView>
        </SafeAreaView>
      </SafeAreaProvider>
    </Modal>
  );
}

/** Instagram unless the creator only lists YouTube. */
function defaultFormat(context: RateContext): RateFormat {
  const networks = context.platforms.map((p) => p.network);
  const network: RateNetwork =
    networks.includes('youtube') && !networks.includes('instagram') ? 'youtube' : 'instagram';
  return RATE_FORMATS.find((f) => f.network === network)!;
}

/** Best-matching format for a rate card label like "1 Instagram Reel". */
export function formatForLabel(label: string): RateFormat | undefined {
  const t = label.toLowerCase();
  const yt = t.includes('youtube') || t.includes('yt');
  if (t.includes('short')) return RATE_FORMATS.find((f) => f.id === 'yt_short');
  if (t.includes('integrat')) return RATE_FORMATS.find((f) => f.id === 'yt_integration');
  if (yt || t.includes('video')) return RATE_FORMATS.find((f) => f.id === 'yt_video');
  if (t.includes('story')) return RATE_FORMATS.find((f) => f.id === 'ig_story');
  if (t.includes('post') || t.includes('carousel')) return RATE_FORMATS.find((f) => f.id === 'ig_post');
  if (t.includes('reel')) return RATE_FORMATS.find((f) => f.id === 'ig_reel');
  return undefined;
}

function Group({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={styles.group}>
      <Text style={styles.groupLabel}>{label}</Text>
      {children}
    </View>
  );
}

function Chips({
  options, value, onChange,
}: {
  options: { id: string; label: string }[];
  value: string;
  onChange: (id: string) => void;
}) {
  return (
    <View style={styles.chips}>
      {options.map((o) => {
        const on = o.id === value;
        return (
          <Pressable key={o.id} onPress={() => onChange(o.id)} style={[styles.chip, on && styles.chipOn]}>
            <Text style={[styles.chipText, on && styles.chipTextOn]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.surface },
  flex: { flex: 1 },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 16, paddingTop: 8, paddingBottom: 8,
  },
  iconButton: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  heading: { ...Type.subheading, color: Colors.onSurface },
  body: { padding: 20, paddingBottom: 32, gap: 22 },

  result: { padding: 18, borderRadius: 20, backgroundColor: Colors.surfaceContainerLow, gap: 6 },
  resultLabel: { ...Type.label, color: Colors.onSurfaceVariant },
  resultRange: { ...Type.heading, color: Colors.primary },
  resultBasis: { ...Type.bodySmall, color: Colors.onSurfaceVariant },
  resultEmpty: { ...Type.body, color: Colors.onSurfaceVariant },

  row: { flexDirection: 'row', gap: 12 },
  // Matches the inputs in DealForm and the settings fields.
  input: {
    ...Type.body, color: Colors.onSurface,
    backgroundColor: Colors.surfaceContainerLow, borderRadius: 14,
    paddingHorizontal: 16, paddingVertical: 14,
  },
  group: { gap: 10 },
  groupLabel: { ...Type.label, color: Colors.onSurfaceVariant },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingHorizontal: 14, paddingVertical: 9, borderRadius: 999,
    backgroundColor: Colors.surfaceContainerLow,
  },
  chipOn: { backgroundColor: 'rgba(75, 142, 255, 0.16)' },
  chipText: { ...Type.bodySmall, color: Colors.onSurfaceVariant },
  chipTextOn: { color: Colors.primary },
  note: { ...Type.bodySmall, color: Colors.outline },

  footer: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 8 },
  submit: { borderRadius: ButtonSize.radius, overflow: 'hidden' },
  submitDisabled: { opacity: 0.45 },
  submitBg: { height: ButtonSize.height, alignItems: 'center', justifyContent: 'center' },
  submitText: { ...Type.button, color: Colors.onAction },
});
