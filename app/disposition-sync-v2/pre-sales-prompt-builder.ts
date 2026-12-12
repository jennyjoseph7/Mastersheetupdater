import { INJECTION_GUARD, USER_DATA_DELIMITER, USER_DATA_END_DELIMITER } from '@/lib/ai/ai-config';

export const ALL_DISPOSITIONS: Record<string, string> = {

  // ── Pre-Sales (Canonical AutoBot Master Taxonomy + Legacy Aliases) ──

  "Converted": "The customer completes the purpose of the sales campaign by confirming a vehicle booking, purchase, or confirmed showroom/test-drive conversion. KEY PHRASES: \"I want to book this vehicle\", \"please confirm my booking\", \"I am ready to buy\", \"go ahead with the booking\", \"I will book the car this week\"",

  "Feedback Provided": "The customer provides feedback, rating, or review about the vehicle, dealership, or inquiry experience. KEY PHRASES: \"I want to give feedback\", \"service was good\", \"rating is 5 stars\", \"feedback about sales team\", \"overall experience was satisfactory\", \"my review of the dealership\"",

  "Test Drive Booked": "The customer successfully books or confirms a specific test drive slot with date and time. KEY PHRASES: \"test drive booked for tomorrow\", \"book test drive for Saturday 10 AM\", \"I have scheduled a test drive\", \"test drive slot confirmed\", \"booked test drive for this weekend\"",

  "Showroom Visit Booked": "The customer explicitly confirms a showroom visit with both date and time. KEY PHRASES: \"I will visit the showroom tomorrow at 11 AM\", \"booked showroom visit for Saturday\", \"I am coming to the showroom on Friday afternoon\", \"confirmed visit to dealership at 4 PM\", \"schedule visit for tomorrow morning\"",

  "Showroom Visit Planned": "The customer agrees or plans to visit the showroom, but the exact date and time are not yet confirmed. KEY PHRASES: \"I have a visit planned to the showroom\", \"I plan to visit next week\", \"I am scheduled to visit sometime soon\", \"I am coming to the showroom soon\", \"my visit is planned for next week\", \"I will drop by your dealership soon\"",

  "Will decide later, will purchase within 15 days": "The customer said they would decide to buy the vehicle within 15 days. KEY PHRASES: \"I will decide in a couple of days\", \"give me 2 to 3 days to decide\", \"I will get back to you in a few days\", \"I need 2 days to think about it\", \"let me check and I will call you back in 2 days\", \"I will decide within the next 3 days\", \"give me some time, I will let you know in 2 to 3 days\", \"I will confirm in a day or two\", \"I need a few days to decide on this\", \"I will let you know in about 3 days\", \"I will decide in the next few days\"",

  "Will decide later, will purchase within 1 to 3 months": "The customer said they would decide to buy the vehicle within 1 to 3 months. KEY PHRASES: \"I will decide in about a month\", \"give me a month's time to decide\", \"I will get back to you in 3 to 4 weeks\", \"I need about 20 days to decide\", \"I will confirm in a month\", \"I will decide within the next month\", \"call me after a month I will have an answer\", \"I need about 30 days to check and confirm\", \"I will decide in around 3 weeks to a month\", \"give me a month to think it over\", \"I will decide in about 2 months\", \"call me after 2 months I will decide then\"",

  "Will decide later, exploring options": "The customer said they will decide on the purchase of the vehicle at a later time and are only exploring all their options now. KEY PHRASES: \"I am just looking around\", \"I am exploring all my options\", \"I haven't decided yet\", \"I am still considering my choices\", \"I will think about it and let you know\", \"I need to compare first\", \"I am not ready to commit yet\", \"just browsing for now\", \"I will let you know later when I decide\", \"I am gathering information before deciding\"",

  "Just Exploring": "The customer only wants to know about the vehicle but does not show active intent to buy. KEY PHRASES: \"I am just exploring\", \"I just want to know about the vehicle\", \"I am checking options\", \"I do not show intent to buy\", \"I am only looking for information\", \"just browsing, not buying now\", \"I am in the early stages of research\"",

  "Will call showroom themselves": "The customer will contact the dealership or showroom themselves directly. KEY PHRASES: \"I will call the showroom myself\", \"I will contact the dealership directly\", \"let me reach out to them on my own\", \"I will call them myself\", \"I do not need you to call, I will call them\", \"I prefer to call the showroom directly\", \"I will call the sales team myself\"",

  "Requested Callback": "The customer asked to call back at a later date or specific time (same day or week). KEY PHRASES: \"requested a callback\", \"requested callback\", \"callback requested\", \"asked for a callback\", \"customer requested a callback\", \"requested a callback at a more convenient time\", \"initiated a follow-up call\", \"follow-up call\", \"call me back sometime later\", \"please call me after some time\", \"call me in the evening\", \"can you call back tomorrow\", \"please call me next week\", \"I am busy right now call me later\", \"call me after an hour\", \"please call again in some time\", \"I am in a meeting call me later\", \"call me back in the afternoon\", \"can you call after two days\", \"I am occupied call me later\", \"please call me after 6 PM\", \"I will be free later call me then\", \"call me back at this time tomorrow\", callback, call back later",

  "Follow Up Required": "The customer shows interest but needs follow up next week or later to convince them. KEY PHRASES: \"I need to think about it\", \"I will consider and get back to you\", \"can you call me again next week\", \"I need to discuss with my family first\", \"not ready to decide yet, please follow up\", \"send me more information first\", \"I am interested but need more details\"",

  "Purchased elsewhere": "The customer already purchased a vehicle elsewhere. KEY PHRASES: \"I already purchased a car from another dealer\", \"I already bought a vehicle elsewhere\", \"I purchased a car from a different showroom\", \"already purchased from another brand\", \"already bought, not interested anymore\", \"I already made the purchase elsewhere\", \"I already have a car from another dealer\"",

  "Enquired for Pricing": "The customer asked for the price, on-road price, offers, or discounts of the vehicle. KEY PHRASES: \"what is the price of the vehicle\", \"how much does it cost\", \"what is the pricing\", \"I want to know the price\", \"can you tell me the cost\", \"what is the price range\", \"do you have a price list\", \"how much is the car\", \"what is the on-road price\"",

  "Enquired for Offers": "The customer asked about current offers, discounts, festive schemes, or special deals on the vehicle. KEY PHRASES: \"what are the offers\", \"any discounts available\", \"are there any offers\", \"what is the special offer\", \"discount schemes\", \"festive offers available\", \"any cash benefits\"",

  "Enquired for EMI": "The customer asked about EMI, down payment, loan schemes, interest rates, or financing options. KEY PHRASES: \"what is the EMI\", \"how much is the down payment\", \"do you have loan options\", \"what is the monthly installment\", \"interest rate on car loan\", \"finance schemes available\", \"what will be the EMI per month\"",

  "Enquired for Specifications": "The customer asked for the specifications, mileage, engine, or features of the vehicle. KEY PHRASES: \"what are the specifications\", \"tell me about the features\", \"what is the mileage\", \"what engine does it have\", \"what is the fuel type\", \"does it have automatic transmission\", \"what is the seating capacity\", \"what are the safety features\", \"I want to know the specs\"",

  "Enquired for Test Drive": "The customer asked for a test drive or wanted to experience the vehicle. KEY PHRASES: \"can I book a test drive\", \"I want to schedule a test drive\", \"when can I take a test drive\", \"is a test drive available\", \"I would like to test drive the car\", \"how do I book a test drive\", \"I want to experience the vehicle first\"",

  "Enquired for Showroom Visit": "The customer asked about visiting the showroom or showroom timings. KEY PHRASES: \"can I visit the showroom\", \"I want to come to the showroom\", \"when is the showroom open\", \"I would like to see the car at the showroom\", \"can I come see the vehicle\", \"I want a showroom visit\", \"when can I visit your dealership\"",

  "Enquired for Brochure": "The customer asked for a brochure, catalog, or spec sheet. KEY PHRASES: \"can I get a brochure\", \"send me the brochure please\", \"I want the vehicle brochure\", \"where can I download the brochure\", \"I need a brochure for this car\", \"brochure please\", \"share the brochure link\"",

  "Enquired for Dealership Details": "The customer asked for dealership address, location, or contact info. KEY PHRASES: \"what is your dealership address\", \"where is your showroom located\", \"can you give me the dealership contact\", \"what are your opening hours\", \"how do I reach your showroom\", \"I need the dealership location\", \"give me the showroom address\"",

  "Interested in another car same dealership": "The customer is interested in a different vehicle model from the same dealership. KEY PHRASES: \"I am interested in a different model\", \"I want to know about another car from your showroom\", \"I am looking for a different vehicle\", \"not this model but I am interested in another one\", \"I want to see the other model you have\", \"I am interested in a different variant\", \"show me another model from your dealership\", \"I am looking for a different car than this one\", \"I want information about another vehicle you sell\", \"I am interested in a different car from your showroom\", \"not this one, I like another model from your brand\"",

  "Enquired for Car Exchange": "The customer asked about vehicle trade-in, evaluation, or exchange bonus offers. KEY PHRASES: \"can I exchange my old car\", \"do you offer exchange\", \"what is the exchange bonus\", \"I want to trade in my old vehicle\", \"car evaluation for exchange\", \"exchange offer available\", \"value of my old vehicle\"",

  "Enquired for Stock & Availability": "The customer asked about vehicle stock availability, waiting period, or delivery timeline. KEY PHRASES: \"is this model available in stock\", \"what is the waiting period\", \"when can I get delivery\", \"do you have ready stock\", \"which colors are in stock\", \"how long for delivery\"",

  "Comparing with another brand": "The customer is comparing the vehicle with another brand or competitor. KEY PHRASES: \"I am comparing this with another brand\", \"I am also looking at other brands\", \"how does this compare to Brand X\", \"I am considering other options too\", \"I want to compare before deciding\", \"I am looking at competitors as well\"",

  "Customer Busy": "The customer was busy and could not speak at that moment without giving a callback time. KEY PHRASES: \"I am busy right now\", \"I am in a meeting\", \"I am driving at the moment\", \"I am at work can't talk\", \"I am currently occupied\", \"I am in the middle of something\", \"I am not free now\", \"this is not a good time\", \"I am with a client right now\", \"I am in a conference\", \"I am on the other line\", \"I cannot talk I am busy\", \"I am attending to something urgent\", \"I am in a class right now\"",

  "Call Disconnected": "Live interaction was established, but the customer disconnected early or hung up abruptly. KEY PHRASES: \"call got disconnected\", \"customer hung up\", \"line went dead\", \"the call dropped\", \"the line disconnected suddenly\", \"we lost the connection\", \"the call cut off\", \"I got disconnected\", \"the network dropped the call\", \"the call got cut in between\", \"we were talking and then it disconnected\", \"the line broke\", \"call ended unexpectedly\", \"suddenly the call ended\"",

  "Agent Disconnected Call": "The agent or system disconnected early due to flow boundary or silence. KEY PHRASES: \"call ended by agent\", \"system ended call\", \"call timed out\", \"disconnected by system\"",

  "General Inquiry": "The customer asked generic questions not specific to the vehicle campaign. KEY PHRASES: \"can you tell me more about the company\", \"what does your company do\", \"how can I reach you\", \"do you have a website\", \"what is your customer care number\", \"general questions about the brand\", \"I want to know about your services in general\"",

  "Not Interested": "The customer explicitly said they are not interested in the vehicle. KEY PHRASES: \"I am not interested in this offer\", \"I have no interest in buying right now\", \"don't need any car\", \"I am not looking for any vehicle\", \"I am not interested please don't call\", \"I don't want this\", \"I have no interest in anything from you\", \"I am not interested in anything you are offering\", \"this does not interest me\", \"not interested in any sales campaign\", \"please don't waste my time I am not interested\"",

  "No buying intent": "The customer does not want to purchase a car nor are they interested in the car. KEY PHRASES: \"I do not want to purchase a car\", \"I have no intention of buying\", \"I am not looking to buy a car\", \"no buying intent at all\", \"I have no interest in purchasing a car\", \"I do not plan to buy a car\", \"I am not in the market for a car right now\"",

  "Lost to Competition": "The customer bought a competitor brand's vehicle. KEY PHRASES: \"I already bought from a competitor\", \"I purchased a different brand\", \"I went with another manufacturer\", \"I bought a car from Brand X instead\", \"I chose another brand over yours\", \"I already have a vehicle from your competitor\", \"I made the purchase with another dealer\"",

  "Purchase Postponed": "The customer indicates that the purchase has been postponed. KEY PHRASES: \"I will buy later not now\", \"my purchase is postponed\", \"I am delaying the purchase\", \"I will buy after some months\", \"not buying right now, maybe later\", \"the purchase has been deferred to next quarter\", \"I will purchase once I have the funds ready\"",

  "Invalid Lead": "The customer is not a valid lead or wrong number. KEY PHRASES: \"this is not a valid number\", \"the number is not reachable\", \"I don't know anything about this\", \"there is no such person here\", \"this lead is incorrect\", \"the information you have is wrong\", \"I don't have any vehicle from this brand\", \"I never owned such a car\", \"this number is not associated with any service\", \"the details you have are outdated and wrong\", \"this is an invalid record\", \"I have no relation to this vehicle\"",

  "Voicemail": "If the call reached voicemail, IVR greeting, or automated system. KEY PHRASES: \"please leave a message\", \"your call is very important to us\", \"the person you are trying to reach is not available\", \"please leave your name and number\", \"we will get back to you as soon as possible\", \"you have reached the voicemail of\", \"please call back later\", voicemail greeting, automated message, recording prompt",

  "No Response": "The customer did not speak or respond at all. KEY PHRASES: the customer remained completely silent, did not respond, no answer on the call, complete silence on the line, customer did not speak a single word, dead air during the call, customer did not acknowledge, no verbal response from the customer",

  "Language barrier": "The customer asked to speak in a different language and the conversation could not finish. KEY PHRASES: \"I do not understand what you are saying\", \"can you speak in Hindi\", \"I speak Telugu only\", \"please talk in Kannada\", \"I cannot follow English\", \"main Hindi mein baat karta hoon\", \"nenu Telugu lo matladatha\", \"do you speak Tamil\", \"I don't know this language\", \"I can't understand you\", \"please get someone who speaks Malayalam\", \"I need to speak in my language\", \"I am not comfortable in English\", \"speak slower I don't understand\", \"what language are you speaking?\"",

  "Audio Issue": "There were technical audio issues hearing either party. KEY PHRASES: \"I cannot hear you properly\", \"your voice is breaking\", \"you are sounding very distant\", \"I am not able to hear clearly\", \"there is a lot of disturbance\", \"I can barely hear you\", \"the audio is not clear\", \"your voice is cutting in and out\", \"speak louder I can't hear\", \"there is an echo on the line\", \"I cannot hear what you are saying\", \"the audio is very poor\", \"I am struggling to hear your voice\", \"you are breaking up I can't hear\"",

  "Talk to Human": "The customer asked to speak to a human executive. KEY PHRASES: \"I want to talk to a real person\", \"can you connect me to a human executive\", \"I need to speak with a customer service representative\", \"please transfer me to an actual person\", \"I don't want to talk to a machine\", \"connect me to a human agent please\", \"I need to speak with someone who can help directly\", \"can I talk to a live person\", \"I want to speak with a customer care executive\", \"please connect me to your support team\", \"I need a human to help me with this\", \"let me speak to your manager\", \"I want to talk to a real human being\", \"transfer me to a customer service agent\"",

  "Is not decision maker": "The customer said they are not the right person to speak to in their family. KEY PHRASES: \"I am not the owner of the vehicle\", \"the car belongs to my father\", \"my husband handles all car matters\", \"someone else takes care of the vehicle\", \"I cannot decide about this\", \"you need to speak to the owner\", \"this is not my vehicle to decide on\", \"I don't handle the car maintenance\", \"my son takes care of the car\", \"the vehicle is registered under my wife's name\", \"I am just the driver\", \"the decision maker is not here\", \"I have no authority to book service\", \"you need to talk to the person who owns the car\"",

  "Test Drive Completed": "The customer already completed a test drive. KEY PHRASES: \"I already did the test drive\", \"I have already taken a test drive\", \"test drive was completed last week\", \"I already experienced the vehicle\", \"I have already driven the car\", \"test drive completed with your dealership\"",

  "Rejected": "The customer repeatedly rejected the offer or refused to speak. KEY PHRASES: \"I am not interested in this\", \"please stop calling me\", \"do not call me again\", \"I do not want this service\", \"I already said no\", \"how many times do I have to say no\", \"I told you I am not interested\", \"please remove my number\", \"I don't need anything from you\", \"stop wasting my time\", \"I am not going to take this service\", \"do not contact me anymore\", \"I have no requirement at this time\", \"not now and not ever\"",

  "Enquired for Others": "The customer asked for other details not listed above. KEY PHRASES: \"I have another question\", \"can I ask about something else\", \"I need other information\", \"I want to know about something different\", \"this is not what I was looking for, I need...\"",

  "Others": "All other disposition details not listed above. KEY PHRASES: any other response that does not match any of the above dispositions exactly, miscellaneous responses, unique situations not covered by other categories. NOTE: NEVER use 'Others' if the summary or conversation indicates a callback was requested ('Requested Callback'), customer was busy, test drive booked, or showroom visit planned.",
};

export interface AiValidationCandidate {
  index: number;
  summary: string;
  history: string;
  currentDisp: string;
  model: string;
  outcome: string;
  callDuration: string;
  leadSource: string;
}

export interface LlmParseResult {
  rowIndex: number;
  isCorrect: boolean;
  correctedDisposition: string | null;
  preferredShowroom: string | null;
  summaryMatches: boolean;
  transcriptSummary: string | null;
  confidence: string;
  reason: string;
}

export function buildPreSalesValidationPrompt(
  batch: AiValidationCandidate[],
  batchIndex: number,
  batchSize: number,
): { system: string; user: string; temperature: number; maxTokens: number } | null {
  if (!batch.length) return null;

  const dispDefs = Object.keys(ALL_DISPOSITIONS).map(k => `- "${k}": ${ALL_DISPOSITIONS[k]}`).join('\n');

  const promptLines = batch.map((c, idx) => {
    const safeSummary = sanitizeForPrompt(c.summary);
    const safeHistory = sanitizeForPrompt(c.history);
    const safeDisp = sanitizeForPrompt(c.currentDisp);
    const safeModel = sanitizeForPrompt(c.model);
    const safeOutcome = sanitizeForPrompt(c.outcome);
    const safeDuration = sanitizeForPrompt(c.callDuration);
    const safeSource = sanitizeForPrompt(c.leadSource);

    let line = `Row ${idx}:`;
    if (safeSummary) line += `\n--- BEGIN SUMMARY ---\n${safeSummary}\n--- END SUMMARY ---`;
    if (safeHistory) line += `\n--- BEGIN CONVERSATION HISTORY ---\n${safeHistory}\n--- END CONVERSATION HISTORY ---`;
    line += `\nCurrent Disposition: "${safeDisp}"`;
    if (safeModel) line += `\nVehicle Model: "${safeModel}"`;
    if (safeOutcome) line += `\nCall Outcome: "${safeOutcome}"`;
    if (safeDuration) line += `\nCall Duration: "${safeDuration}"`;
    if (safeSource) line += `\nLead Source: "${safeSource}"`;
    return line;
  }).join('\n\n---\n\n');

  const examples = `Example 1: Transcript "call me in the evening", Current "Requested Callback" → isCorrect: true
Example 2: Transcript "How much does it cost?", Current "General Inquiry" → isCorrect: false, correctedDisposition: "Enquired for Pricing"
Example 3: Transcript "Book test drive Saturday 10 AM", Current "Enquired for Test Drive" → isCorrect: false, correctedDisposition: "Test Drive Booked"
Example 4: Transcript "I will think and let you know", Current "Not Interested" → isCorrect: false, correctedDisposition: "Will decide later, exploring options"
Example 5: Transcript "Already bought Honda last week", Current "Not Interested" → isCorrect: false, correctedDisposition: "Purchased elsewhere"
Example 6: Transcript "Please call back tomorrow", Current "contacted" → isCorrect: false, correctedDisposition: "Requested Callback"`;

  const systemMsg = `You are a strict, multilingual disposition auditor for automotive Pre-Sales outbound calls. Evaluate whether "Current Disposition" is the MOST SPECIFIC, ACCURATE disposition supported by the Conversation History (strongest evidence) and Summary.
MULTILINGUAL & INCOMPLETE TRANSCRIPT DECODING:
- Conversation History may be in English, Telugu, Kannada, Hindi, Tamil, Malayalam, code-mixed languages (e.g. English+Telugu, English+Kannada), Romanized transliteration (Tenglish/Kanglish/Hinglish), or incomplete/broken ASR fragments.
- Decode Agent + Customer turns together into clear English meaning ("transcriptSummary") before judging the disposition. Do not guess if the transcript is only greetings/noise; if clear intent exists even in broken native phrases, trust the decoded transcript.
INTENT & HOT/WARM/COLD RULES:
1. Generic raw statuses ("contacted", "connected", "completed", "answered") are NEVER valid final dispositions — ALWAYS set isCorrect: false and pick the matching specific disposition.
2. Converted / Hot leads (confirmed booking, test drive booked, showroom visit booked, ready to buy) and Warm / Follow-up leads (any active interest, enquiry for price/EMI/offers/specs/exchange/stock/brochure/other model, showroom visit planned, callback requested, or deferred purchase decision) MUST be classified to their specific Hot/Warm disposition — NEVER leave them as vague "General Inquiry", "Follow Up Required", or "Others" when a more specific intent is clear.
3. Cold / Terminal leads (explicit refusal, purchased elsewhere, wrong number, disconnected, voicemail, silence) must be classified accurately so they are not treated as Warm/Hot.
4. Only mark isCorrect: true when Current Disposition is already the most accurate match.
${INJECTION_GUARD}

VALID DISPOSITIONS:
${dispDefs}

EXAMPLES:
${examples}`;

  const userPrompt = `Evaluate these rows. For EACH row (0 to ${batch.length - 1}), respond with ONE JSON object:
{"rowIndex":0,"isCorrect":true,"correctedDisposition":null,"preferredShowroom":null,"summaryMatches":true,"transcriptSummary":null,"confidence":"high","reason":"The summary clearly matches the disposition."}

Also include:
- "preferredShowroom": customer's preferred showroom/branch if explicitly mentioned (e.g. "Bannerghatta Road"), else null.
- "summaryMatches" and "transcriptSummary": if Conversation History is present (non-empty and detailed), summarize the transcript in 1-2 factual sentences ("transcriptSummary") and compare it against Summary ("summaryMatches": true if same intent/outcome, false if they contradict or key details differ). If Conversation History is empty or too short/inconclusive, set "summaryMatches": true and "transcriptSummary": null.

Rows:
${USER_DATA_DELIMITER}
${promptLines}
${USER_DATA_END_DELIMITER}

Respond as a JSON array of ${batch.length} objects in order (rowIndex 0..${batch.length - 1}). ONLY valid JSON.`;

  return {
    system: systemMsg,
    user: userPrompt,
    temperature: 0.3,
    maxTokens: 2400,
  };
}

export function parseLlmResponse(text: string, batchIndex: number, batchSize: number, batch?: any[]): LlmParseResult[] {
  const parseItems = (items: any[]): LlmParseResult[] => {
    const slotCount = batch?.length || items.length;
    const mapped = new Array<LlmParseResult>(slotCount);
    items.forEach((item: any, idx: number) => {
      const localIdx = typeof item?.rowIndex === 'number' && item.rowIndex >= 0 && item.rowIndex < slotCount && !mapped[item.rowIndex]
        ? item.rowIndex
        : idx;
      if (localIdx < 0 || localIdx >= slotCount) return;
      let isCorrect = Boolean(item.isCorrect);
      let correctedDisposition = item.correctedDisposition || null;
      let reason = item.reason || '';

      mapped[localIdx] = {
        rowIndex: (batchIndex * batchSize) + localIdx,
        isCorrect,
        correctedDisposition,
        preferredShowroom: item.preferredShowroom || null,
        summaryMatches: item.summaryMatches !== false,
        transcriptSummary: typeof item.transcriptSummary === 'string' && item.transcriptSummary.trim() ? item.transcriptSummary.trim() : null,
        confidence: item.confidence || 'medium',
        reason,
      };
    });
    return Array.from({ length: slotCount }, (_, idx) => mapped[idx] || {
      rowIndex: (batchIndex * batchSize) + idx,
      isCorrect: true,
      correctedDisposition: null,
      preferredShowroom: null,
      summaryMatches: true,
      transcriptSummary: null,
      confidence: 'low',
      reason: '',
    });
  };

  let cleaned = text.trim();
  const tryParseArray = (raw: string): any[] | null => {
    try {
      const fullParsed = JSON.parse(raw);
      if (Array.isArray(fullParsed)) return fullParsed;
      if (typeof fullParsed === 'string') {
        const inner = JSON.parse(fullParsed);
        if (Array.isArray(inner)) return inner;
      }
    } catch { /* fall through */ }
    return null;
  };

  let arr = tryParseArray(cleaned);
  if (arr) return parseItems(arr);

  cleaned = cleaned.replace(/```(?:json)?\s*/gi, '').replace(/```/g, '').trim();
  arr = tryParseArray(cleaned);
  if (arr) return parseItems(arr);

  const match = cleaned.match(/\[[\s\S]*\]/);
  if (match) {
    arr = tryParseArray(match[0]);
    if (arr) return parseItems(arr);
  }

  // Try line-by-line: scan for individual JSON objects
  const lines = cleaned.split('\n').filter(l => l.trim());
  const results: any[] = [];
  for (const line of lines) {
    try {
      const parsed = JSON.parse(line.trim());
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) results.push(parsed);
    } catch { /* skip unparseable lines */ }
  }
  if (results.length > 0) return parseItems(results);

  console.warn('[parseLlmResponse] Failed to parse LLM response for batch', batchIndex, 'text:', text.slice(0, 200));
  return [];
}

export function hashStr(str: string): string {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = ((hash << 5) - hash) + str.charCodeAt(i);
    hash |= 0;
  }
  return 'h' + Math.abs(hash).toString(36);
}

function sanitizeForPrompt(text: string): string {
  if (!text) return '';
  let s = String(text);
  s = s.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');
  s = s.replace(/"/g, "'");
  if (s.length > 2500) s = s.substring(0, 2500) + '...[truncated]';
  return s;
}
