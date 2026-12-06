import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { getAppContainer } from '../../bootstrap/container';
import { AppProvider, useApp } from '../context/AppContext';
import { LegalConsentProvider, useLegalConsent } from '../context/LegalConsentContext';
import { PremiumProvider } from '../context/PremiumContext';
import { WelcomeConsentDialog } from './WelcomeHeroParts';
import { trackMarketingEvent } from './analytics';

const LaunchFlowContent: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const { data, loading, updateProfile } = useApp();
  const { termsEvaluation, acceptTerms, acknowledgePrivacy } = useLegalConsent();
  const navigate = useNavigate();
  const [dialogOpen, setDialogOpen] = useState(false);

  const hasInProgressCalibration = Boolean(
    data?.calibrationSession &&
      data.calibrationSession.stage !== 'complete' &&
      (data.calibrationSession.messages.length > 0 || data.calibrationSession.stage !== 'intro'),
  );

  useEffect(() => {
    if (loading) return;
    if (termsEvaluation.requiresAcceptance) {
      setDialogOpen(true);
      return;
    }
    navigate(data?.profile.onboardingCompleted && !hasInProgressCalibration ? '/' : '/onboarding');
  }, [data?.profile.onboardingCompleted, hasInProgressCalibration, loading, navigate, termsEvaluation.requiresAcceptance]);

  const recordFirstUseLegalAcceptance = () => {
    if (!termsEvaluation.requiresAcceptance) return;
    acceptTerms(termsEvaluation.status === 'renewal_required' ? 'terms_renewal' : 'first_use_terms');
    acknowledgePrivacy();
    trackMarketingEvent('consent_accepted');
  };

  const handleStartCalibration = () => {
    recordFirstUseLegalAcceptance();
    trackMarketingEvent('calibration_started');
    setDialogOpen(false);
    onClose();
    navigate('/onboarding');
  };

  const handleSkipToDashboard = async () => {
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
