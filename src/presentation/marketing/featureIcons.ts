import type React from 'react';
import {
  Brain,
  CalendarDays,
  Dumbbell,
  Repeat,
  ScanLine,
  Target,
  Timer,
  Wind,
} from 'lucide-react';
import type { FeatureIconKey } from './featuresData';

export const FEATURE_ICONS: Record<FeatureIconKey, React.ComponentType<{ className?: string }>> = {
  coach: Brain,
  habits: Repeat,
  goals: Target,
  planner: CalendarDays,
  focus: Timer,
  workouts: Dumbbell,
  nutrition: ScanLine,
  breathing: Wind,
};
