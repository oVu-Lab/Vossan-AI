import React, { createContext, useContext } from 'react';

type MarketingServices = {
  getWaitlistTurnstileToken: () => Promise<string | undefined>;
};

const MarketingServicesContext = createContext<MarketingServices | null>(null);

export const MarketingServicesProvider: React.FC<
  React.PropsWithChildren<MarketingServices>
> = ({ children, ...services }) => (
  <MarketingServicesContext.Provider value={services}>
    {children}
  </MarketingServicesContext.Provider>
);

export function useMarketingServices(): MarketingServices {
  const services = useContext(MarketingServicesContext);
  if (!services) throw new Error('Marketing services are unavailable.');
  return services;
}
