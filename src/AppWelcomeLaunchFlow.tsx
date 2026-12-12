import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { getAppContainer } from './bootstrap/container';
import { AppProvider, useApp } from './presentation/context/AppContext';
import { LegalConsentProvider, useLegalConsent } from './presentation/context/LegalConsentContext';
import { PremiumProvider } from './presentation/context/PremiumContext';
import { WelcomeConsentDialog } from './presentation/marketing/WelcomeConsentDialog';
import { trackMarketingEvent } from './presentation/marketing/analytics';

const LaunchFlowContent: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const { data, loading, updateProfile } = useApp();
  const { termsEvaluation, acceptTerms, acknowledgePrivacy } = useLegalConsent();
  const location = useLocation();
  const navigate = useNavigate();
  const [dialogOpen, setDialogOpen] = useState(false);
  const initialPathnameRef = useRef(location.pathname);
  const calibrationEventSent = useRef(false);
  const initializedRef = useRef(false);
  const submittingRef = useRef(false);

  useEffect(() => {
    if (location.pathname !== initialPathnameRef.current) {
      setDialogOpen(false);
      onClose();
    }
  }, [location.pathname, onClose]);

  const hasInProgressCalibration = Boolean(
    data?.calibrationSession &&
      data.calibrationSession.stage !== 'complete' &&
      (data.calibrationSession.messages.length > 0 || data.calibrationSession.stage !== 'intro'),
  );

  useEffect(() => {
    if (loading || initializedRef.current || submittingRef.current) return;
    initializedRef.current = true;
    if (termsEvaluation.requiresAcceptance) {
      setDialogOpen(true);
      return;
    }
    const needsCalibration = !data?.profile.onboardingCompleted || hasInProgressCalibration;
    if (needsCalibration && !calibrationEventSent.current) {
      calibrationEventSent.current = true;
      trackMarketingEvent('calibration_started');
    }
    navigate(needsCalibration ? '/onboarding' : '/');
  }, [data?.profile.onboardingCompleted, hasInProgressCalibration, loading, navigate, termsEvaluation.requiresAcceptance]);

  const recordFirstUseLegalAcceptance = () => {
    if (!termsEvaluation.requiresAcceptance) return;
    acceptTerms(termsEvaluation.status === 'renewal_required' ? 'terms_renewal' : 'first_use_terms');
    acknowledgePrivacy();
    trackMarketingEvent('consent_accepted');
  };

  const handleStartCalibration = () => {
    if (submittingRef.current) return;
    submittingRef.current = true;
    recordFirstUseLegalAcceptance();
    if (!calibrationEventSent.current) {
      calibrationEventSent.current = true;
      trackMarketingEvent('calibration_started');
    }
    setDialogOpen(false);
    onClose();
    navigate('/onboarding');
  };

  const handleSkipToDashboard = async () => {
    if (submittingRef.current) return;
    submittingRef.current = true;
    recordFirstUseLegalAcceptance();
    setDialogOpen(false);
    await updateProfile({ onboardingCompleted: true });
    onClose();
    navigate('/');
  };

  return (
    <WelcomeConsentDialog
      open={dialogOpen}
      onClose={() => {
        setDialogOpen(false);
        onClose();
      }}
      termsVersion={termsEvaluation.currentPolicyVersion}
      hasInProgressCalibration={hasInProgressCalibration}
      onboardingCompleted={Boolean(data?.profile.onboardingCompleted)}
      onStartCalibration={handleStartCalibration}
      onSkipToDashboard={() => void handleSkipToDashboard()}
    />
  );
};

const services = getAppContainer();

const WelcomeLaunchFlow: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const serviceValue = useMemo(() => services, []);
  return (
    <AppProvider services={serviceValue}>
      <PremiumProvider>
        <LegalConsentProvider>
          <LaunchFlowContent onClose={onClose} />
        </LegalConsentProvider>
      </PremiumProvider>
    </AppProvider>
  );
};

export default WelcomeLaunchFlow;
