import { Response } from 'express';
import { AuthRequest } from '../middleware/auth.js';

interface ToneConfig {
  label: string;
  criteriaSummary: string;
  guidelines: string;
}

const TONE_CONFIGS: Record<string, ToneConfig> = {
  friendly: {
    label: 'Polite & Encouraging',
    criteriaSummary: 'Warm, appreciative, courteous, and supportive.',
    guidelines:
      'TONE (POLITE & ENCOURAGING):\n' +
      '- Be warm, appreciative, and courteous ("Kindly", "Thank you for your support").\n' +
      '- Briefly offer help if needed and close warmly.'
  },
  urgent: {
    label: 'Urgent & Deadline-Driven',
    criteriaSummary: 'High-priority, deadline-focused, and action-oriented.',
    guidelines:
      'TONE (URGENT & DEADLINE-DRIVEN):\n' +
      '- Prefix with "[URGENT]".\n' +
      '- State the strict deadline and immediate action clearly without extra prose.'
  },
  professional: {
    label: 'Professional & Direct',
    criteriaSummary: 'Crisp, objective, and deliverables-focused.',
    guidelines:
      'TONE (PROFESSIONAL & DIRECT):\n' +
      '- Be objective, crisp, and direct.\n' +
      '- State the core action and timeline clearly in minimal lines.'
  },
  formal: {
    label: 'Formal & Institutional',
    criteriaSummary: 'Official Anurag University CSE administrative protocol.',
    guidelines:
      'TONE (FORMAL & INSTITUTIONAL):\n' +
      '- Use formal academic wording suited to Anurag University CSE Department.\n' +
      '- Keep the directive official, dignified, and concise.'
  }
};

const GROQ_MODELS = ['qwen/qwen3.8-27b', 'openai/gpt-oss-120b', 'openai/gpt-oss-20b'];

const toSubjectSnippet = (text: string, maxLen = 48): string => {
  const clean = text.trim().replace(/\s+/g, ' ');
  return clean.length > maxLen ? `${clean.slice(0, maxLen).trim()}...` : clean;
};

export const generateDraft = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { prompt, tone = 'formal', type = 'email' } = req.body;

    if (!prompt || !prompt.trim()) {
      res.status(400).json({ success: false, message: 'Prompt instructions are required.' });
      return;
    }

    const cleanPrompt = prompt.trim();
    const toneConfig = TONE_CONFIGS[tone] || TONE_CONFIGS.formal;
    const userFullName = req.user?.fullName || 'Academic Coordinator';
    const userDesignation = req.user?.designation || 'Department of CSE';

    const groqApiKey = process.env.GROQ_API_KEY;

    if (groqApiKey && groqApiKey.trim() !== '') {
      for (const modelName of GROQ_MODELS) {
        try {
          const systemContent = `You are the AI Academic Assistant for the CSE Department at Anurag University.
Draft SHORT, CRISP, and MEANINGFUL ${type} messages ready to send immediately.

STRICT LENGTH & STYLE RULES:
- Keep the entire output SHORT (strictly under 90–110 words, or 4–7 concise lines).
- Avoid fluff, long greetings, repetitive explanations, or filler paragraphs.
- Every line must carry clear meaning, action, or deadline.
- Output PLAIN TEXT ONLY. NEVER use asterisks/stars (* or **), markdown formatting, or headings (#). Use plain dashes (-) or numbers (1., 2.) for lists.

Selected Tone: ${toneConfig.label}
${toneConfig.guidelines}

FORMAT FOR "${type.toUpperCase()}":
- email: "Subject: ...", brief 1-line greeting, 1-2 short meaningful paragraphs or 2-3 plain bullets, and compact sign-off (${userFullName}, ${userDesignation}, CSE, Anurag University).
- task: Title, 1-sentence objective, 2-3 concise deliverable bullets, and deadline line.
- announcement: "CIRCULAR: CSE DEPARTMENT", date (${new Date().toLocaleDateString('en-IN')}), 2-4 crisp sentences/bullets, and short sign-off.
- meeting: Title, 1-line purpose, 3-4 short bullet agenda items, and time/venue line.`;

          const userContent = `Draft a short, meaningful ${type} in a "${toneConfig.label}" tone (plain text only, no stars or asterisks) for:\n"${cleanPrompt}"`;

          const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${groqApiKey.trim()}`
            },
            body: JSON.stringify({
              model: modelName,
              messages: [
                { role: 'system', content: systemContent },
                { role: 'user', content: userContent }
              ],
              temperature: tone === 'friendly' ? 0.65 : 0.5,
              max_tokens: 280
            })
          });

          const json = (await response.json()) as any;
          if (json.choices && json.choices.length > 0 && json.choices[0].message?.content) {
            const cleanedDraft = json.choices[0].message.content
              .replace(/<think>[\s\S]*?<\/think>/gi, '')
              .replace(/^\s*\*\s+/gm, '- ')
              .replace(/\*/g, '')
              .trim();
            res.json({
              success: true,
              data: {
                draft: cleanedDraft,
                tone,
                toneLabel: toneConfig.label,
                criteriaSummary: toneConfig.criteriaSummary,
                provider: `Groq (${modelName})`
              }
            });
            return;
          }
        } catch (modelErr) {
          console.warn(`Groq model ${modelName} error, trying next:`, modelErr);
        }
      }
    }

    // Concise tone-specific fallback templates
    const dateStr = new Date().toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric'
    });
    const subjectSnippet = toSubjectSnippet(cleanPrompt);
    let draft = '';

    if (type === 'email') {
      if (tone === 'friendly') {
        draft = `Subject: Gentle Reminder: ${subjectSnippet}\n\nDear Faculty Colleagues,\n\nThank you for your continued dedication. Kindly ${cleanPrompt}\n\nPlease reach out if you need any assistance.\n\nWarm regards,\n${userFullName}\n${userDesignation}, CSE Dept., Anurag University`;
      } else if (tone === 'urgent') {
        draft = `Subject: [URGENT] ${subjectSnippet}\n\nDear Faculty Members,\n\nThis requires immediate attention: ${cleanPrompt}\n\nPlease complete this within the stipulated deadline to keep departmental schedules on track.\n\nRegards,\n${userFullName}\n${userDesignation}, CSE Dept., Anurag University`;
      } else if (tone === 'professional') {
        draft = `Subject: ${subjectSnippet}\n\nDear Faculty Members,\n\nPlease note the following action item:\n${cleanPrompt}\n\nKindly update completion status on UniSync by the scheduled due date.\n\nRegards,\n${userFullName}\n${userDesignation}, CSE Dept., Anurag University`;
      } else {
        draft = `Subject: Official Notice: ${subjectSnippet}\n\nRespected Faculty Members,\n\nIn accordance with departmental guidelines, please ensure the following:\n${cleanPrompt}\n\nTimely compliance is requested.\n\nSincerely,\n${userFullName}\n${userDesignation}, CSE Dept., Anurag University`;
      }
    } else if (type === 'task') {
      if (tone === 'friendly') {
        draft = `Task: ${subjectSnippet}\n\nObjective:\n${cleanPrompt}\n\nSteps:\n• Prepare and verify the required records.\n• Upload completed files via the UniSync portal.\n\nFeel free to contact the coordination desk if you need support.`;
      } else if (tone === 'urgent') {
        draft = `[URGENT TASK] ${subjectSnippet}\n\nAction Required:\n${cleanPrompt}\n\nDeliverables:\n• Verify and finalize required documents.\n• Submit on UniSync before the strict deadline.`;
      } else if (tone === 'professional') {
        draft = `Task: ${subjectSnippet}\n\nScope:\n${cleanPrompt}\n\nDeliverables:\n• Complete documentation in prescribed format.\n• Submit via UniSync for review.`;
      } else {
        draft = `Official Task Directive: ${subjectSnippet}\n\nDetails:\n${cleanPrompt}\n\nCompliance:\n• Adhere to AU CSE academic standards.\n• Upload verified records to UniSync on time.`;
      }
    } else if (type === 'announcement') {
      if (tone === 'friendly') {
        draft = `CSE DEPARTMENT NOTICE (${dateStr})\n\nDear Faculty & Students,\n\n${cleanPrompt}\n\nThank you for your cooperation and support.\n\nWarm regards,\nCSE Academic Desk, Anurag University`;
      } else if (tone === 'urgent') {
        draft = `[URGENT CIRCULAR] CSE DEPARTMENT (${dateStr})\n\nAttention: All Concerned\n${cleanPrompt}\n\nImmediate compliance is required within the specified deadline.\n\nBy Order,\nDean & HOD (CSE), Anurag University`;
      } else if (tone === 'professional') {
        draft = `DEPARTMENT NOTICE: CSE (${dateStr})\n\n${cleanPrompt}\n\nPlease complete the required action as scheduled.\n\nHOD, CSE Dept., Anurag University`;
      } else {
        draft = `CIRCULAR: DEPARTMENT OF CSE, ANURAG UNIVERSITY\nDate: ${dateStr}\n\n${cleanPrompt}\n\nAll concerned are requested to comply accordingly.\n\nBy Order,\nHead of Department (CSE)`;
      }
    } else {
      if (tone === 'friendly') {
        draft = `Meeting Invite: ${subjectSnippet}\n\nDear Colleagues,\nYou are warmly invited to discuss: ${cleanPrompt}\n\nAgenda:\n1. Brief review & updates\n2. Action plan & support needed\n\nVenue / Mode: Department Hall / Google Meet`;
      } else if (tone === 'urgent') {
        draft = `[URGENT MEETING] ${subjectSnippet}\n\nPurpose: ${cleanPrompt}\n\nAgenda:\n1. Immediate compliance review\n2. Action items & strict deadlines\n\nAttendance is mandatory. Venue: Dept. Board Room / Google Meet.`;
      } else if (tone === 'professional') {
        draft = `Meeting Notice: ${subjectSnippet}\n\nPurpose: ${cleanPrompt}\n\nAgenda:\n1. Status overview\n2. Key deliverables & timelines\n3. Responsibility assignment\n\nMode: Virtual / Conference Room`;
      } else {
        draft = `OFFICIAL MEETING NOTICE — CSE DEPARTMENT\nDate: ${dateStr}\n\nSubject: ${subjectSnippet}\nPurpose: ${cleanPrompt}\n\nAgenda:\n1. Review of ongoing academic records\n2. Resolutions & next steps\n\nBy Order, HOD (CSE), Anurag University`;
      }
    }

    res.json({
      success: true,
      data: {
        draft,
        tone,
        toneLabel: toneConfig.label,
        criteriaSummary: toneConfig.criteriaSummary,
        provider: 'UniSync Academic AI Assistant'
      }
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};
