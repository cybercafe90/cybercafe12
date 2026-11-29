-- Verification metadata prevents legacy/unverified checklists from being displayed as official.
alter table public.services
  add column if not exists required_documents_verified boolean not null default false,
  add column if not exists eligibility_verified boolean not null default false,
  add column if not exists application_method_verified boolean not null default false,
  add column if not exists guidance_last_verified_at date;

-- Fail closed: clear legacy checklists, unverified guidance and old source flags before reseeding.
update public.services
set required_documents = '{}'::text[],
    required_documents_verified = false,
    eligibility = '',
    eligibility_verified = false,
    application_method = '',
    application_method_verified = false,
    official_url = null,
    official_url_verified = false,
    guidance_last_verified_at = null
where is_active = true;

-- Verified official-source guidance for the public service catalogue.
-- Reviewed against the linked official authority pages on 2026-11-29.
-- Only populate document lists where the cited official source exposes service-specific evidence.
-- Other services intentionally retain an empty checklist until their exact current requirements are verified.

update public.services
set
  description = 'Jammu and Kashmir domicile certificate application assistance. The competent Revenue authority determines eligibility and issues the certificate.',
  required_documents = array[
    'Aadhaar card of the applicant',
    'Address proof selected from the current Jansugam service page',
    'Evidence for the applicant’s exact Rule 5 route only: PRC or parent PRC; birth certificate; qualifying residence or education records; migrant registration; service certificate; or spouse domicile and marriage proof, as applicable. These are alternative routes, not a combined mandatory set.'
  ],
  eligibility = 'Individual applicants. Eligibility depends on the applicable Rule 5 route and supporting evidence; residence, family status and education routes are not interchangeable. Confirm the applicant-specific route with the official service page.',
  application_method = 'Register and apply through the J&K Jansugam service. The official service page lists online, kiosk and in-person submission modes. Select the correct service and Tehsil before submission.',
  official_url = 'https://jansugam.jk.gov.in/getServiceDesc.html?serviceId=19080002',
  official_url_verified = true,
  updated_at = now()
where category_slug = 'revenue' and name = 'Domicile Certificate';

update public.services
set
  description = 'Income certificate application assistance through the J&K Revenue Department. The Tehsildar concerned determines the certificate outcome.',
  required_documents = array[
    'Identity proof of the applicant',
    'Address proof of the applicant',
    'Identity proof and address proof of dependants, where applicable to the application',
    'Ration card',
    'Salary certificate or other documentary proof of income',
    'Khasra Girdawari or Jamabandi, where applicable'
  ],
  eligibility = 'The Jansugam service is available to individual applicants. The authority assesses the income evidence and any dependent or land-record details relevant to the case.',
  application_method = 'Register on Jansugam, select the Income Certificate service defined by the Revenue Department, complete the form and submit through an available online, kiosk or in-person mode. The official service page lists the current enclosure categories.',
  official_url = 'https://jansugam.jk.gov.in/getServiceDesc.html?serviceId=18340013',
  official_url_verified = true,
  updated_at = now()
where category_slug = 'revenue' and name = 'Income Certificate';

update public.services
set
  description = 'Search assistance for digitised Jammu and Kashmir Records of Rights, including Jamabandi information. Certified extracts and corrections follow the Revenue Department process.',
  required_documents = array[]::text[],
  eligibility = 'Online record search is based on the available land-record identifiers. Access to certified extracts, applications or corrections depends on the relevant Revenue Department process and the applicant’s interest in the land.',
  application_method = 'Use the official J&K land-records portal to search digitised Records of Rights. The Government order identifies survey number or owner name as search options. For Fard issuance or corrections, follow the current service route shown by the Revenue Department or concerned Tehsil.',
  official_url = 'https://landrecords.jk.gov.in/',
  official_url_verified = true,
  updated_at = now()
where category_slug = 'revenue' and name = 'Fard / Jamabandi Assistance';

update public.services
set
  description = 'PAN application, correction and reprint assistance using the authorised channels identified by the Income Tax Department.',
  required_documents = array[
    'Proof of identity as prescribed for the applicant category and current PAN form',
    'Proof of address as prescribed for the applicant category and current PAN form',
    'Proof of date of birth or date of incorporation, as applicable'
  ],
  eligibility = 'A person or entity required to obtain PAN under applicable Income-tax law may apply. The correct form and evidence depend on applicant type, citizenship and entity status.',
  application_method = 'Use the official Income Tax Department PAN guidance to select the current form and an authorised UTIITSL or Protean eGov channel. For an eligible Aadhaar-based Instant e-PAN route, check the current conditions on the Income Tax e-Filing portal.',
  official_url = 'https://www.incometaxindia.gov.in/en/pan',
  official_url_verified = true,
  updated_at = now()
where category_slug = 'central' and name = 'PAN Card Assistance';

update public.services
set
  description = 'ABHA creation assistance through the Ayushman Bharat Digital Mission. ABHA is a voluntary digital health account; it is not an insurance policy or a guarantee of scheme benefits.',
  required_documents = array[
    'The NHA brochure states that no document upload is needed for the Aadhaar-based creation route; the applicant uses an Aadhaar number and mobile number'
  ],
  eligibility = 'The applicant must choose an available ABDM-supported creation and verification route and provide their own consent. Do not create an account using another person’s Aadhaar or mobile without their informed participation.',
  application_method = 'Use an official ABDM-supported ABHA creation channel. The linked NHA brochure describes the Aadhaar-based route and alternatives through supported apps or ABDM-registered health facilities. The applicant must review and provide their own consent.',
  official_url = 'https://abdm.gov.in/strapicms/uploads/ABHA_Brochure_Piano_final_b972459053.pdf',
  official_url_verified = true,
  updated_at = now()
where category_slug = 'central' and name = 'ABHA Assistance';

update public.services
set
  description = 'Udyam registration assistance through the official Ministry of MSME portal. Registration is government-provided and free; BABA’S CYBER CAFE does not charge a government registration fee.',
  required_documents = array[
    'The official portal states that documents or proof do not need to be uploaded for registration',
    'Keep the Aadhaar number of the proprietor, managing partner or HUF karta available, as applicable',
    'For a company, LLP, cooperative, society or trust, check the portal’s current PAN and GSTIN requirements for the organisation or authorised signatory'
  ],
  eligibility = 'A person intending to establish an eligible micro, small or medium enterprise may apply. Classification depends on the current investment and turnover criteria. Entity-specific Aadhaar, PAN and GSTIN rules apply.',
  application_method = 'Apply only through the official Udyam Registration portal. The process is online, paperless and self-declaration based. Verify Aadhaar and complete the PAN and other applicable data checks on the portal. Do not pay a third-party website claiming to be the government registration portal.',
  official_url = 'https://udyamregistration.gov.in/',
  official_url_verified = true,
  updated_at = now()
where category_slug = 'central' and name = 'MSME / Udyam Assistance';

update public.services
set
  description = 'Food business licensing and registration assistance through the official FSSAI FoSCoS portal.',
  required_documents = array[]::text[],
  eligibility = 'Food Business Operators must select the correct Kind of Business and premises. The applicable registration or licence category depends on the current FoSCoS eligibility criteria and business facts.',
  application_method = 'Use FoSCoS to select the business activity and premises, then consult its current eligibility checker, document list, fee structure and instructions. Jammu and Kashmir may have additional business-type-specific documents; check the current FoSCoS state document list before filing.',
  official_url = 'https://foscos.fssai.gov.in/',
  official_url_verified = true,
  updated_at = now()
where category_slug = 'central' and name = 'Food Licence / FSSAI Assistance';

update public.services
set
  description = 'Trade mark application assistance using the official IP India filing workflow. Filing does not guarantee registration.',
  required_documents = array[
    'Applicant or proprietor details',
    'Representation of the trade mark (word, logo or other applicable mark)',
    'Description of goods or services and the proposed Nice class or classes',
    'User affidavit and supporting proof, if prior use is claimed',
    'Power of Attorney, if filing through an authorised agent and required for the case'
  ],
  eligibility = 'IP India states that a person or entity claiming to be the proprietor of a trade mark may apply, including individuals, start-ups, small and medium enterprises, companies, partnership firms, trusts and societies. Correct class selection and ownership must be assessed before filing.',
  application_method = 'Search existing marks, identify the correct goods or services class, select the correct applicant category and current form, file through IP India e-Filing, pay the applicable official fee and monitor examination and opposition stages.',
  official_url = 'https://ipindia.gov.in/application-workflow/trademark-filing-process',
  official_url_verified = true,
  updated_at = now()
where category_slug = 'central' and name = 'Trademark Application Assistance';

update public.services
set
  description = 'Driving licence and learner licence application assistance through the Ministry of Road Transport and Highways Parivahan portal.',
  required_documents = array[
    'One acceptable proof of address and age from the current Parivahan list',
    'Form 1 self-declaration of physical fitness, where required',
    'Form 1A medical certificate, where applicable to the application',
    'Form 5 driving-school certificate, where applicable',
    'Photograph, where requested by the current application flow'
  ],
  eligibility = 'Eligibility depends on the licence class, applicant age, learner-licence status, medical requirements and current Motor Vehicles rules. The Parivahan portal and licensing authority determine the applicable conditions.',
  application_method = 'Select the relevant driving licence service on Parivahan, choose the licensing authority and application type, review the current form and document list, pay the displayed official fee and attend any required test or RTO appointment.',
  official_url = 'https://parivahan.gov.in/parivahan/',
  official_url_verified = true,
  updated_at = now()
where category_slug = 'rto' and name in ('Driving Licence Assistance', 'Learner Licence Assistance', 'Licence Renewal');

update public.services
set
  description = 'Vehicle registration certificate and related transaction assistance through Parivahan. Document requirements depend on the transaction type.',
  required_documents = array[
    'For normal sale transfer: Form 29 and Form 30',
    'Certificate of Registration',
    'Valid vehicle insurance certificate',
    'Pollution Under Control certificate, where applicable',
    'PAN of seller and purchaser or Form 60, where applicable',
    'Purchaser proof of date of birth and address',
    'Additional documents such as NOC, chassis/engine pencil print, purchaser undertaking, photograph or tax clearance only where the official transaction checklist requires them'
  ],
  eligibility = 'The registered owner, purchaser, successor or other legally authorised applicant may use the relevant vehicle transaction route. Requirements differ for sale, death of owner, auction, interstate transfer, hypothecation and other transactions.',
  application_method = 'Open the relevant Vehicle Related Service on Parivahan, enter the vehicle registration details, select the exact transaction and follow the portal-generated checklist. The linked official ownership-transfer page describes the separate document sets for sale, death and auction cases.',
  official_url = 'https://mparivahan.parivahan.gov.in/mstatic/english/rc-info-ownership.html',
  official_url_verified = true,
  updated_at = now()
where category_slug = 'rto' and name = 'RC-related Services';

update public.services
set
  description = 'Online challan information and status assistance through official Parivahan services.',
  required_documents = array[]::text[],
  eligibility = 'Use the official portal’s supported vehicle or challan search route. Availability of details depends on the record and the authority that issued the challan.',
  application_method = 'Open the official Parivahan portal and select the relevant e-Challan or vehicle service. Verify the challan details and any payment request on the official portal before proceeding.',
  official_url = 'https://parivahan.gov.in/parivahan/',
  official_url_verified = true,
  updated_at = now()
where category_slug = 'rto' and name = 'Challan Information Assistance';

update public.services
set
  description = 'Birth registration and certificate assistance through Srinagar Municipal Corporation and the linked J&K citizen-service channels.',
  required_documents = array[]::text[],
  eligibility = 'Registration and certificate availability depend on the place and date of birth, existing registration record and applicable Registrar of Births and Deaths process. Delayed registration or a non-availability case may follow a different route.',
  application_method = 'Start from the Srinagar Municipal Corporation Citizen Services page and follow its Birth & Death Registration link. Confirm the correct service, registrar jurisdiction and live enclosure list before filing.',
  official_url = 'https://smcsrinagar.jk.gov.in/',
  official_url_verified = true,
  updated_at = now()
where category_slug = 'smc' and name = 'Birth Registration Assistance';

update public.services
set
  description = 'Death registration and certificate assistance through Srinagar Municipal Corporation and the linked J&K citizen-service channels.',
  required_documents = array[]::text[],
  eligibility = 'Registration and certificate availability depend on the place and date of death, existing registration record and applicable Registrar of Births and Deaths process. Delayed registration or a non-availability case may follow a different route.',
  application_method = 'Start from the Srinagar Municipal Corporation Citizen Services page and follow its Birth & Death Registration link. Confirm the correct service, registrar jurisdiction and live enclosure list before filing.',
  official_url = 'https://smcsrinagar.jk.gov.in/',
  official_url_verified = true,
  updated_at = now()
where category_slug = 'smc' and name = 'Death Registration Assistance';

update public.services
set
  description = 'Building permission and related urban development application assistance for the Srinagar area.',
  required_documents = array[]::text[],
  eligibility = 'Applicability depends on the property location, land use, building proposal and the competent urban local body or development authority.',
  application_method = 'Use the official J&K Housing and Urban Development building permission system linked by Srinagar Municipal Corporation. Review the current application-specific checklist and jurisdiction before filing.',
  official_url = 'https://huddobps.jk.gov.in/',
  official_url_verified = true,
  updated_at = now()
where category_slug = 'smc' and name = 'Building Permission Assistance';

update public.services
set
  description = 'New trade registration and renewal assistance through Srinagar Municipal Corporation’s official e-Billing and Revenue Portal.',
  required_documents = array[]::text[],
  eligibility = 'For commercial establishments and businesses within the relevant Srinagar Municipal Corporation jurisdiction. The exact registration, licence and tax requirements depend on the business and applicable municipal rules.',
  application_method = 'Use the official SMC e-Billing and Revenue Portal for new trade registration or renewal. Check the live portal checklist, applicable category, assessment and government charges before payment.',
  official_url = 'https://smctradetax.jk.gov.in/',
  official_url_verified = true,
  updated_at = now()
where category_slug = 'smc' and name = 'Trade Licence Assistance';

update public.services
set
  description = 'Labour registration and establishment-related online application assistance through the Jammu and Kashmir Labour Department portal.',
  required_documents = array[]::text[],
  eligibility = 'The applicable registration depends on the establishment, employer, workforce and labour law service selected. Do not use this entry as a construction-worker or welfare-scheme eligibility determination.',
  application_method = 'Use the official J&K Labour Department portal and follow the form-specific checklist for the selected registration, licence, notice or return. The portal may require establishment details and identity/address evidence as specified in the current form.',
  official_url = 'https://www.jklabour.com/',
  official_url_verified = true,
  updated_at = now()
where category_slug = 'labour' and name = 'Labour Registration Assistance';

-- Mark only the exact records reviewed against the sources above.
-- Empty checklists remain false even when a department portal link is verified.
update public.services s
set required_documents_verified = v.docs_verified,
    eligibility_verified = v.eligibility_verified,
    application_method_verified = v.method_verified,
    guidance_last_verified_at = date '2026-11-29'
from (values
 ('revenue','Domicile Certificate',true,true,true),
 ('revenue','Income Certificate',true,true,true),
 ('revenue','Fard / Jamabandi Assistance',false,true,true),
 ('central','PAN Card Assistance',false,false,true),
 ('central','ABHA Assistance',true,true,true),
 ('central','MSME / Udyam Assistance',true,true,true),
 ('central','Food Licence / FSSAI Assistance',false,true,true),
 ('central','Trademark Application Assistance',true,true,true),
 ('rto','Driving Licence Assistance',true,true,true),
 ('rto','Learner Licence Assistance',true,true,true),
 ('rto','Licence Renewal',true,true,true),
 ('rto','RC-related Services',true,true,true),
 ('rto','Challan Information Assistance',false,true,true),
 ('smc','Birth Registration Assistance',false,false,true),
 ('smc','Death Registration Assistance',false,false,true),
 ('smc','Building Permission Assistance',false,true,true),
 ('smc','Trade Licence Assistance',false,true,true),
 ('labour','Labour Registration Assistance',false,true,true)
) as v(category_slug,name,docs_verified,eligibility_verified,method_verified)
where s.category_slug = v.category_slug and s.name = v.name;

comment on column public.services.required_documents_verified is 'True only when required_documents were checked against the linked official service source.';
comment on column public.services.eligibility_verified is 'True only when eligibility was checked against the linked official service source.';
comment on column public.services.application_method_verified is 'True only when application_method was checked against the linked official service source.';
comment on column public.services.guidance_last_verified_at is 'Date when the linked source and associated guidance were last reviewed.';
