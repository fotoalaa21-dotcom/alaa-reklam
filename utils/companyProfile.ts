import { CONTACT_INFO } from '../constants';
import { SiteConfig } from '../types';
import { useSiteConfig } from '../SiteConfigContext';

export interface CompanyProfile {
  phone: string;
  whatsapp: string;
  email: string;
  addressAr: string;
  addressTr: string;
  taxOffice: string;
  taxNumber: string;
  legalName: string;
}

/**
 * Returns company profile with site_config values taking precedence,
 * cleanly falling back to constants.ts defaults.
 */
export function getCompanyProfile(siteConfig?: SiteConfig | null): CompanyProfile {
  const cfg = siteConfig || null;
  const sys = cfg?.systemSettings;
  const contact = cfg?.contactInfo;
  const footer = cfg?.footerSocial;

  const phone = contact?.phone || sys?.contactPhone || footer?.phone || CONTACT_INFO.phone;
  const whatsapp = contact?.whatsapp || sys?.contactWhatsapp || footer?.whatsapp || CONTACT_INFO.whatsapp;
  const email = contact?.email || sys?.contactEmail || footer?.email || CONTACT_INFO.email;
  const addressAr = contact?.addressAr || sys?.addressAr || contact?.address || footer?.address || CONTACT_INFO.address;
  const addressTr = contact?.addressTr || sys?.addressTr || contact?.address || footer?.address || CONTACT_INFO.address;
  const taxOffice = contact?.taxOffice || sys?.taxOffice || 'Mersin V.D.';
  const taxNumber = contact?.taxNumber || sys?.taxNumber || '981722594325';
  const legalName = contact?.legalName || sys?.legalName || 'ALAA REKLAM VE MATBAA SAN. TİC. LTD. ŞTİ.';

  return {
    phone,
    whatsapp,
    email,
    addressAr,
    addressTr,
    taxOffice,
    taxNumber,
    legalName
  };
}

/**
 * React hook to get real-time company profile bound to SiteConfigContext.
 */
export function useCompanyProfile(): CompanyProfile {
  const { siteConfig } = useSiteConfig();
  return getCompanyProfile(siteConfig);
}
