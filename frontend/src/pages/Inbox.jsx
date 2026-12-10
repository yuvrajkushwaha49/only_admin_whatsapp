import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import inboxApi from '../services/inbox.service';
import leadsService from '../services/leads.service';
import api from '../services/api';
import { initSocket, getSocket } from '../services/socket';
import { useAuth } from '../hooks/useAuth';
import TemplateMediaSelector from '../components/TemplateMediaSelector';
import { LEAD_STATUS_OPTIONS } from '../data/indiaStatesDistricts';
import '../styles/inbox.css';

export default function Inbox() {
  const { user, isSuperAdmin } = useAuth();
  const userRole = String(user?.role || '').toLowerCase();
  const isAgent = userRole === 'agent' || userRole === 'marketer';
  const userRef = useRef(user);
  useEffect(() => {
    userRef.current = user;
  }, [user]);
  const canDelete = Boolean((isSuperAdmin && isSuperAdmin()) || userRole === 'superadmin' || userRole === 'owner');
  const [searchParams] = useSearchParams();
  const targetContactId = searchParams.get('contactId');
  const targetPhone = searchParams.get('phone');
  const targetName = searchParams.get('name');
  const handledTargetRef = useRef(false);

  // Multi-Account Selection State
  const [accounts, setAccounts] = useState([]);
  const [selectedAccountId, setSelectedAccountId] = useState('all');
  const selectedAccountIdRef = useRef(selectedAccountId);
  useEffect(() => {
    selectedAccountIdRef.current = selectedAccountId;
  }, [selectedAccountId]);

  // State
  const [conversations, setConversations] = useState([]);
  const [selectedConversation, setSelectedConversation] = useState(null);
  const [messages, setMessages] = useState([]);
  const [loadingConversations, setLoadingConversations] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [filter, setFilter] = useState('all'); // all, unread, assigned_to_me, unassigned, closed
  const [searchQuery, setSearchQuery] = useState('');
  const [inputText, setInputText] = useState('');
  const [sending, setSending] = useState(false);
  const [showCrmPanel, setShowCrmPanel] = useState(false);
  const [stats, setStats] = useState(null);
  const [copiedPhone, setCopiedPhone] = useState(false);

  // Pagination State for Conversations & Messages
  const [convPage, setConvPage] = useState(1);
  const [hasMoreConversations, setHasMoreConversations] = useState(true);
  const [loadingMoreConversations, setLoadingMoreConversations] = useState(false);
  const [hasMoreMessages, setHasMoreMessages] = useState(true);
  const [loadingOlderMessages, setLoadingOlderMessages] = useState(false);
  const shouldScrollBottomRef = useRef(true);

  // CRM details & notes
  const [notes, setNotes] = useState([]);
  const [newNote, setNewNote] = useState('');
  const [teamMembers, setTeamMembers] = useState([]);
  const [newTagInput, setNewTagInput] = useState('');
  const [conversationLead, setConversationLead] = useState(null);
  const [updatingLead, setUpdatingLead] = useState(false);

  // Template Modal
  const [showTemplateModal, setShowTemplateModal] = useState(false);
  const [templates, setTemplates] = useState([]);
  const [selectedTemplate, setSelectedTemplate] = useState(null);
  const [templateVariables, setTemplateVariables] = useState({});
  const [templateMediaUrl, setTemplateMediaUrl] = useState('');
  const [templateMediaUploading, setTemplateMediaUploading] = useState(false);
  const [sendingTemplate, setSendingTemplate] = useState(false);
  const [templateSearchTerm, setTemplateSearchTerm] = useState('');
  const [loadingTemplates, setLoadingTemplates] = useState(false);

  // Media Modal
  const [showMediaModal, setShowMediaModal] = useState(false);
  const [mediaType, setMediaType] = useState('image');
  const [mediaUrl, setMediaUrl] = useState('');
  const [mediaUploading, setMediaUploading] = useState(false);
  const [mediaCaption, setMediaCaption] = useState('');
  const [sendingMedia, setSendingMedia] = useState(false);

  // Delete Conversation Modal
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deletingConversation, setDeletingConversation] = useState(false);

  // Notification / Alert
  const [alertMsg, setAlertMsg] = useState(null);

  const messagesEndRef = useRef(null);
  const textareaRef = useRef(null);
  const conversationListRef = useRef(null);
  const chatMessagesRef = useRef(null);

  // Independent scroll wheel handlers so scrolling anywhere in sidebar only scrolls sidebar,
  // and scrolling anywhere in chat only scrolls chat.
  const handleSidebarWheel = (e) => {
    if (conversationListRef.current) {
      if (!e.target.closest('.conversation-list')) {
        conversationListRef.current.scrollTop += e.deltaY;
      }
    }
  };

  const handleChatWheel = (e) => {
    if (chatMessagesRef.current) {
      if (!e.target.closest('.chat-messages-container')) {
        chatMessagesRef.current.scrollTop += e.deltaY;
      }
    }
  };

  // Stable ref for selectedConversation in socket callbacks
  const selectedConversationRef = useRef(selectedConversation);
  useEffect(() => {
    selectedConversationRef.current = selectedConversation;
  }, [selectedConversation]);

  // Debounced search query (300ms) to eliminate keystroke lag
  const [debouncedSearch, setDebouncedSearch] = useState('');
  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedSearch(searchQuery);
    }, 300);
    return () => clearTimeout(handler);
  }, [searchQuery]);

  // 1. One-time Setup: Accounts, Stats, Team Members, Templates & Socket.IO
  useEffect(() => {
    loadAccounts();
    loadStats();
    loadTeamMembers();
    loadTemplates();

    // Setup Socket.IO once
    const socket = initSocket();
    if (socket) {
      socket.on('inbox:new_message', handleIncomingSocketMessage);
      socket.on('inbox:message_status', handleSocketStatusUpdate);
      socket.on('inbox:conversation_updated', handleSocketConversationUpdated);
    }

    // Gentle background sync every 25 seconds
    const interval = setInterval(() => {
      loadConversations(false, selectedAccountIdRef.current);
      loadStats(selectedAccountIdRef.current);
    }, 25000);

    return () => {
      clearInterval(interval);
      if (socket) {
        socket.off('inbox:new_message', handleIncomingSocketMessage);
        socket.off('inbox:message_status', handleSocketStatusUpdate);
        socket.off('inbox:conversation_updated', handleSocketConversationUpdated);
      }
    };
  }, []); // Run strictly once on mount!

  // 1.1 Deep-link Contact: If navigated from Contacts page with ?contactId=...&phone=...
  useEffect(() => {
    if (isAgent) return;
    if ((targetContactId || targetPhone) && !handledTargetRef.current) {
      handledTargetRef.current = true;
      const initiateAndSelect = async () => {
        try {
          setLoadingConversations(true);
          const res = await inboxApi.initiateConversation({
            contactId: targetContactId,
            phone: targetPhone,
            name: targetName
          });
          if (res.data?.success && res.data.data) {
            const targetConv = res.data.data;
            setConversations(prev => {
              const exists = prev.find(c => c.id === targetConv.id);
              if (exists) {
                return prev.map(c => c.id === targetConv.id ? { ...c, ...targetConv } : c);
              }
              return [targetConv, ...prev];
            });
            setSelectedConversation(targetConv);
            // Auto open the Template selector modal so user can immediately send an approved template!
            setTimeout(() => {
              setShowTemplateModal(true);
            }, 350);
          }
        } catch (err) {
          console.error('[Inbox] Failed to initiate conversation with contact:', err);
          setAlertMsg({ type: 'danger', text: err.response?.data?.message || err.message || 'Failed to open conversation for contact.' });
        } finally {
          setLoadingConversations(false);
        }
      };

      initiateAndSelect();
    }
  }, [targetContactId, targetPhone, targetName]);

  // 2. Fetch conversations smoothly when filter, debounced search, or account changes
  useEffect(() => {
    loadConversations(conversations.length === 0, selectedAccountId);
    loadStats(selectedAccountId);
  }, [filter, debouncedSearch, selectedAccountId]);

  // Join conversation socket room on selection
  const loadConversationLead = async (conv) => {
    if (!conv) {
      setConversationLead(null);
      return;
    }
    try {
      const res = await leadsService.lookup({
        contactId: conv.contact_id || conv.contact?.id || undefined,
        phone: conv.customer_phone || undefined
      });
      if (res.data?.success) {
        setConversationLead(res.data.data || null);
      }
    } catch (_) {
      setConversationLead(null);
    }
  };

  useEffect(() => {
    if (selectedConversation?.id) {
      loadMessages(selectedConversation.id);
      loadNotes(selectedConversation.id);
      loadConversationLead(selectedConversation);

      const socket = getSocket();
      if (socket) {
        socket.emit('join_conversation', selectedConversation.id);
      }

      return () => {
        if (socket) {
          socket.emit('leave_conversation', selectedConversation.id);
        }
      };
    } else {
      setMessages([]);
      setNotes([]);
      setConversationLead(null);
    }
  }, [selectedConversation?.id]);

  // Helper to scroll strictly to the bottom of the chat
  const scrollToBottom = (behavior = 'auto') => {
    if (chatMessagesRef.current) {
      chatMessagesRef.current.scrollTop = chatMessagesRef.current.scrollHeight;
    }
    if (messagesEndRef.current) {
      messagesEndRef.current.scrollIntoView({
        behavior: behavior === 'smooth' ? 'smooth' : 'auto',
        block: 'end'
      });
    }
  };

  // Scroll to bottom when messages update (only if shouldScrollBottomRef is true)
  useEffect(() => {
    if (shouldScrollBottomRef.current) {
      scrollToBottom('smooth');
    }
  }, [messages]);

  // Guarantee absolute deduplication for chat messages feed
  const uniqueMessages = useMemo(() => {
    const seen = new Set();
    return messages.filter(m => {
      const key = m.id
        ? `id_${m.id}`
        : (m.meta_message_id ? `meta_${m.meta_message_id}` : `body_${m.direction}_${m.message_body}_${m.created_at || m.sent_at}`);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [messages]);

  // Helper to determine the WhatsApp Account ID that sent previous messages in this conversation
  const getActiveConversationAccountId = () => {
    // 1. Look for the last outbound message sent in this conversation
    const lastOutbound = [...messages].reverse().find(m => m.direction === 'OUTBOUND' && m.whatsapp_account_id);
    if (lastOutbound?.whatsapp_account_id) {
      return Number(lastOutbound.whatsapp_account_id);
    }
    // 2. Look for any message with whatsapp_account_id in this conversation
    const anyMsgWithAcc = [...messages].reverse().find(m => m.whatsapp_account_id);
    if (anyMsgWithAcc?.whatsapp_account_id) {
      return Number(anyMsgWithAcc.whatsapp_account_id);
    }
    // 3. Fallback to conversation's assigned whatsapp_account_id
    if (selectedConversation?.whatsapp_account_id) {
      return Number(selectedConversation.whatsapp_account_id);
    }
    return null;
  };

  // Filtered Templates for Template Modal (strictly scoped to the active sender number)
  const filteredTemplates = useMemo(() => {
    const activeAccId = getActiveConversationAccountId();
    return templates.filter(t => {
      // Strictly enforce that template belongs to the active conversation's WhatsApp account / number
      if (activeAccId && Number(t.whatsapp_account_id) !== Number(activeAccId)) {
        return false;
      }
      if (!templateSearchTerm.trim()) return true;
      const q = templateSearchTerm.trim().toLowerCase();
      const body = t.body_text || (Array.isArray(t.components) ? t.components.find(c => c.type === 'BODY')?.text : '') || '';
      return (
        t.name?.toLowerCase().includes(q) ||
        t.category?.toLowerCase().includes(q) ||
        body.toLowerCase().includes(q)
      );
    });
  }, [templates, templateSearchTerm, messages, selectedConversation]);

  // Auto-resize composer textarea
  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.style.height = Math.min(textareaRef.current.scrollHeight, 120) + 'px';
    }
  }, [inputText]);

  // 2. Fetch Handlers
  const loadAccounts = async () => {
    try {
      const res = await api.get('/whatsapp/accounts');
      if (res.data?.success) {
        setAccounts(res.data.data || []);
      }
    } catch (err) {
      console.warn('[Inbox] Failed to load WhatsApp accounts:', err);
    }
  };

  const loadConversations = async (showLoading = false, accId = selectedAccountIdRef.current, pageNum = 1) => {
    if (showLoading) setLoadingConversations(true);
    try {
      const res = await inboxApi.getConversations({
        filter,
        search: debouncedSearch,
        accountId: accId,
        page: pageNum,
        limit: 20
      });
      if (res.data?.success) {
        let items = res.data.data || [];
        // Guard to ensure if a specific account is selected, ONLY its conversations are shown
        if (accId && accId !== 'all') {
          items = items.filter(c => String(c.whatsapp_account_id) === String(accId));
        }

        if (pageNum === 1) {
          setConversations(items);
          setConvPage(1);
        } else {
          setConversations(prev => {
            const existingIds = new Set(prev.map(c => c.id));
            const newItems = items.filter(c => !existingIds.has(c.id));
            return [...prev, ...newItems];
          });
        }

        setHasMoreConversations(items.length >= 20);

        // If selected conversation was updated, sync its metadata without triggering refetch loops
        const current = selectedConversationRef.current;
        if (current) {
          const updatedSelected = items.find(c => c.id === current.id);
          if (updatedSelected) {
            if (
              current.unread_count !== updatedSelected.unread_count ||
              current.status !== updatedSelected.status ||
              current.is_window_open !== updatedSelected.is_window_open ||
              current.last_message_text !== updatedSelected.last_message_text
            ) {
              setSelectedConversation(prev => ({ ...prev, ...updatedSelected }));
            }
          } else {
            // Selected conversation does not belong to the selected account!
            setSelectedConversation(items.length > 0 ? items[0] : null);
          }
        }
      }
    } catch (err) {
      console.error('[Inbox] Error loading conversations:', err);
    } finally {
      if (showLoading) setLoadingConversations(false);
    }
  };

  const loadMoreConversations = async () => {
    if (loadingMoreConversations || loadingConversations || !hasMoreConversations) return;
    setLoadingMoreConversations(true);
    try {
      const nextPage = convPage + 1;
      const res = await inboxApi.getConversations({
        filter,
        search: debouncedSearch,
        accountId: selectedAccountIdRef.current,
        page: nextPage,
        limit: 20
      });
      if (res.data?.success) {
        let items = res.data.data || [];
        if (selectedAccountIdRef.current && selectedAccountIdRef.current !== 'all') {
          items = items.filter(c => String(c.whatsapp_account_id) === String(selectedAccountIdRef.current));
        }
        if (items.length > 0) {
          setConversations(prev => {
            const existingIds = new Set(prev.map(c => c.id));
            const newItems = items.filter(c => !existingIds.has(c.id));
            return [...prev, ...newItems];
          });
          setConvPage(nextPage);
        }
        if (items.length < 20) {
          setHasMoreConversations(false);
        }
      }
    } catch (err) {
      console.error('[Inbox] Error loading more conversations:', err);
    } finally {
      setLoadingMoreConversations(false);
    }
  };

  const loadStats = async (accId = selectedAccountIdRef.current) => {
    try {
      const res = await inboxApi.getStats({ accountId: accId });
      if (res.data?.success) {
        setStats(res.data.data);
      }
    } catch (err) {
      console.error('[Inbox] Error loading stats:', err);
    }
  };

  const loadTeamMembers = async () => {
    try {
      const res = await inboxApi.getTeamMembers();
      if (res.data?.success) {
        setTeamMembers(res.data.data || []);
      }
    } catch (err) {
      // Fallback sample team member list
      setTeamMembers([
        { id: 2, name: 'Rahul Sharma (Owner)' },
        { id: 4, name: 'Amit Verma (Agent)' },
        { id: 5, name: 'Pooja Singh (Marketer)' }
      ]);
    }
  };

  const loadTemplates = async (accId = null) => {
    try {
      setLoadingTemplates(true);
      const params = {};
      if (accId) {
        params.accountId = accId;
      }
      const res = await inboxApi.getApprovedTemplates(params);
      if (res.data?.success) {
        const approvedOnly = (res.data.data || []).filter(t => t.status === 'APPROVED');
        const scopedTemplates = accId
          ? approvedOnly.filter(t => Number(t.whatsapp_account_id) === Number(accId))
          : approvedOnly;
        setTemplates(scopedTemplates);
        return scopedTemplates;
      }
    } catch (err) {
      console.error('[Inbox] Error loading templates:', err);
    } finally {
      setLoadingTemplates(false);
    }
    return [];
  };

  const loadMessages = async (convId) => {
    setLoadingMessages(true);
    setHasMoreMessages(true);
    shouldScrollBottomRef.current = true;
    try {
      const res = await inboxApi.getMessages(convId, { limit: 30 });
      if (res.data?.success) {
        const msgs = res.data.data || [];
        setMessages(msgs);
        if (msgs.length < 30) {
          setHasMoreMessages(false);
        }
        // Mark as read on backend and locally
        const targetConv = conversations.find(c => c.id === convId);
        if (targetConv?.unread_count > 0 || selectedConversationRef.current?.unread_count > 0) {
          inboxApi.markRead(convId).catch(console.error);
          window.dispatchEvent(new CustomEvent('inbox:unread_count_changed'));
          loadStats();
        }
        setConversations(prev =>
          prev.map(c => (c.id === convId ? { ...c, unread_count: 0 } : c))
        );
        setSelectedConversation(prev => (prev?.id === convId ? { ...prev, unread_count: 0 } : prev));
        // Guarantee immediate and post-render scroll to the very last message
        requestAnimationFrame(() => {
          scrollToBottom('auto');
          setTimeout(() => scrollToBottom('auto'), 40);
          setTimeout(() => scrollToBottom('auto'), 120);
        });
      }
    } catch (err) {
      console.error('[Inbox] Error loading messages:', err);
    } finally {
      setLoadingMessages(false);
    }
  };

  const loadOlderMessages = async () => {
    if (loadingOlderMessages || loadingMessages || !hasMoreMessages || !selectedConversation?.id || messages.length === 0) return;
    const oldest = messages[0];
    if (!oldest?.created_at) return;

    setLoadingOlderMessages(true);
    shouldScrollBottomRef.current = false;
    const prevScrollHeight = chatMessagesRef.current?.scrollHeight || 0;
    const prevScrollTop = chatMessagesRef.current?.scrollTop || 0;

    try {
      const res = await inboxApi.getMessages(selectedConversation.id, {
        limit: 30,
        before: oldest.created_at
      });
      if (res.data?.success) {
        const older = res.data.data || [];
        if (older.length > 0) {
          setMessages(prev => {
            const existingIds = new Set(prev.map(m => m.id || m.meta_message_id));
            const newBatch = older.filter(m => !existingIds.has(m.id || m.meta_message_id));
            return [...newBatch, ...prev];
          });
          // Preserve scroll position seamlessly
          requestAnimationFrame(() => {
            if (chatMessagesRef.current) {
              const newScrollHeight = chatMessagesRef.current.scrollHeight;
              chatMessagesRef.current.scrollTop = newScrollHeight - prevScrollHeight + prevScrollTop;
            }
          });
        }
        if (older.length < 30) {
          setHasMoreMessages(false);
        }
      }
    } catch (err) {
      console.error('[Inbox] Error loading older messages:', err);
    } finally {
      setLoadingOlderMessages(false);
    }
  };

  // Infinite scroll pagination handlers
  const handleConversationScroll = (e) => {
    const { scrollTop, scrollHeight, clientHeight } = e.target;
    if (scrollHeight - scrollTop - clientHeight < 60) {
      loadMoreConversations();
    }
  };

  const handleChatScroll = (e) => {
    const { scrollTop } = e.target;
    if (scrollTop < 40) {
      loadOlderMessages();
    }
  };

  const loadNotes = async (convId) => {
    try {
      const res = await inboxApi.getNotes(convId);
      if (res.data?.success) {
        setNotes(res.data.data || []);
      }
    } catch (err) {
      console.error('[Inbox] Error loading notes:', err);
    }
  };

  // Helper to deduplicate and append messages safely
  const addMessageSafely = (prevMessages, newMsg) => {
    if (!newMsg) return prevMessages;
    const isDuplicate = prevMessages.some(m => {
      // 1. Check ID match (number or string)
      if (m.id && newMsg.id && String(m.id) === String(newMsg.id)) {
        return true;
      }
      // 2. Check Meta WAMID match
      if (m.meta_message_id && newMsg.meta_message_id && String(m.meta_message_id) === String(newMsg.meta_message_id)) {
        return true;
      }
      // 3. Prevent rapid duplicate outbound echoes within 5 seconds for same conversation
      if (
        m.direction === newMsg.direction &&
        String(m.conversation_id || '') === String(newMsg.conversation_id || '') &&
        m.message_body === newMsg.message_body &&
        Math.abs(new Date(m.created_at || m.sent_at || Date.now()).getTime() - new Date(newMsg.created_at || newMsg.sent_at || Date.now()).getTime()) < 5000
      ) {
        return true;
      }
      return false;
    });

    if (isDuplicate) {
      return prevMessages.map(m => {
        if (
          (m.id && newMsg.id && String(m.id) === String(newMsg.id)) ||
          (m.meta_message_id && newMsg.meta_message_id && String(m.meta_message_id) === String(newMsg.meta_message_id))
        ) {
          return { ...m, ...newMsg };
        }
        return m;
      });
    }

    return [...prevMessages, newMsg];
  };

  // 3. Socket Handlers
  const handleIncomingSocketMessage = (data) => {
    const { conversation, message } = data;
    if (!message) return;

    const currentUser = userRef.current;
    const currentRole = String(currentUser?.role || '').toLowerCase();
    const isRestrictedMember = currentRole === 'agent' || currentRole === 'marketer';
    const currentSelected = selectedConversationRef.current;

    // Restricted members (agent/marketer) must ignore messages for chats not allotted to them
    if (isRestrictedMember && conversation && Number(conversation.assigned_user_id) !== Number(currentUser?.id)) {
      return;
    }

    // If belongs to currently viewed conversation, append safely without duplicates
    if (currentSelected && (message.conversation_id === currentSelected.id || data.conversationId === currentSelected.id)) {
      shouldScrollBottomRef.current = true;
      setMessages(prev => addMessageSafely(prev, message));
    }

    // Update conversation in list
    setConversations(prev => {
      const idx = prev.findIndex(c => c.id === (conversation?.id || message.conversation_id));
      if (idx !== -1) {
        const updated = [...prev];
        const existing = updated[idx];
        if (
          isRestrictedMember &&
          Number(conversation?.assigned_user_id ?? existing.assigned_user_id) !== Number(currentUser?.id)
        ) {
          return prev;
        }
        const isCurrentActive = currentSelected?.id === existing.id;
        updated[idx] = {
          ...existing,
          last_message_text: message.message_body,
          last_message_at: message.created_at || new Date(),
          unread_count: isCurrentActive ? 0 : (existing.unread_count || 0) + (message.direction === 'INBOUND' ? 1 : 0),
          service_window_expires_at: conversation?.service_window_expires_at || existing.service_window_expires_at,
          is_window_open: true
        };
        // Move to top
        const item = updated.splice(idx, 1)[0];
        return [item, ...updated];
      } else if (conversation) {
        if (isRestrictedMember && Number(conversation.assigned_user_id) !== Number(currentUser?.id)) {
          return prev;
        }
        if (selectedAccountIdRef.current && selectedAccountIdRef.current !== 'all') {
          if (String(conversation.whatsapp_account_id) !== String(selectedAccountIdRef.current)) {
            return prev;
          }
        }
        return [conversation, ...prev];
      }
      return prev;
    });
  };

  const handleSocketStatusUpdate = (data) => {
    const { messageId, metaMessageId, status } = data;
    setMessages(prev =>
      prev.map(m => {
        if (m.id === messageId || m.meta_message_id === metaMessageId) {
          return { ...m, message_status: status };
        }
        return m;
      })
    );
  };

  const handleSocketConversationUpdated = (data) => {
    const { conversation } = data;
    if (!conversation) return;

    const currentUser = userRef.current;
    const currentRole = String(currentUser?.role || '').toLowerCase();
    const isRestrictedMember = currentRole === 'agent' || currentRole === 'marketer';

    if (isRestrictedMember) {
      const isAllottedToMe = Number(conversation.assigned_user_id) === Number(currentUser?.id);
      if (!isAllottedToMe) {
        setConversations(prev => prev.filter(c => c.id !== conversation.id));
        if (selectedConversationRef.current?.id === conversation.id) {
          setSelectedConversation(null);
        }
        return;
      }

      setConversations(prev => {
        const exists = prev.some(c => c.id === conversation.id);
        if (exists) {
          return prev.map(c => (c.id === conversation.id ? { ...c, ...conversation } : c));
        }
        if (
          selectedAccountIdRef.current &&
          selectedAccountIdRef.current !== 'all' &&
          String(conversation.whatsapp_account_id) !== String(selectedAccountIdRef.current)
        ) {
          return prev;
        }
        return [conversation, ...prev];
      });
      if (selectedConversationRef.current?.id === conversation.id) {
        setSelectedConversation(prev => ({ ...prev, ...conversation }));
      }
      return;
    }

    setConversations(prev =>
      prev.map(c => (c.id === conversation.id ? { ...c, ...conversation } : c))
    );
    if (selectedConversationRef.current?.id === conversation.id) {
      setSelectedConversation(prev => ({ ...prev, ...conversation }));
    }
  };

  // 4. Send Message Handler
  const handleSendMessage = async (e) => {
    if (e) e.preventDefault();
    const text = inputText.trim();
    if (!text || !selectedConversation || sending) return;

    // Pre-check 24h window
    if (!selectedConversation.is_window_open) {
      setAlertMsg({
        type: 'warning',
        text: 'The 24-hour customer service window has expired. You can only send approved WhatsApp Templates.'
      });
      handleOpenTemplateModal();
      return;
    }

    setSending(true);
    setAlertMsg(null);

    try {
      const res = await inboxApi.sendTextMessage(selectedConversation.id, text);
      if (res.data?.success) {
        const newMsg = res.data.data;
        shouldScrollBottomRef.current = true;
        setMessages(prev => addMessageSafely(prev, newMsg));
        setInputText('');
        // Update list snippet
        setConversations(prev =>
          prev.map(c =>
            c.id === selectedConversation.id
              ? { ...c, last_message_text: text, last_message_at: new Date() }
              : c
          )
        );
      }
    } catch (err) {
      console.error('[Inbox] Send error:', err);
      console.error('[Inbox] Send error response data:', err.response?.data);
      const isExpired = err.response?.data?.code === 'SERVICE_WINDOW_EXPIRED';
      setAlertMsg({
        type: 'danger',
        text: err.response?.data?.error?.message || err.response?.data?.message || 'Failed to send message. Please try again.'
      });
      if (isExpired) {
        setSelectedConversation(prev => ({ ...prev, is_window_open: false }));
        handleOpenTemplateModal();
      }
    } finally {
      setSending(false);
    }
  };

  // 5. Template Message Handler
  const initTemplateVars = (tpl) => {
    if (!tpl) return {};
    const comps = Array.isArray(tpl.components)
      ? tpl.components
      : (typeof tpl.components === 'string' ? JSON.parse(tpl.components || '[]') : []);
    const bodyComp = comps.find(c => (c.type || '').toUpperCase() === 'BODY');
    const text = tpl.body_text || bodyComp?.text || '';
    const placeholders = Array.from(new Set((text.match(/\{\{([a-zA-Z0-9_]+)\}\}/g) || []).map(p => p.replace(/[{}]/g, ''))));
    if (placeholders.length === 0 && tpl.name === 'welcome_msg') {
      placeholders.push('customer_name');
    }
    const initial = {};
    const custName = selectedConversation?.contact?.first_name ||
      selectedConversation?.contact?.name ||
      selectedConversation?.customer_name ||
      'Customer';
    placeholders.forEach(ph => {
      if (ph === 'customer_name' || ph === '1') {
        initial[ph] = custName;
      } else {
        initial[ph] = '';
      }
    });
    return initial;
  };

  const handleOpenTemplateModal = async () => {
    const activeAccId = getActiveConversationAccountId();
    setTemplateSearchTerm('');

    // If we already have templates in memory, initialize right away strictly for this account
    let initialMatching = templates;
    if (activeAccId) {
      initialMatching = templates.filter(t => Number(t.whatsapp_account_id) === Number(activeAccId));
    }
    const defaultTpl = initialMatching.find(t => t.name === 'welcome_msg') || initialMatching[0] || null;
    setSelectedTemplate(defaultTpl);
    setTemplateVariables(initTemplateVars(defaultTpl));
    setShowTemplateModal(true);

    // Refresh approved templates from backend strictly for this account
    try {
      const freshTemplates = await loadTemplates(activeAccId);
      if (freshTemplates && freshTemplates.length > 0) {
        setSelectedTemplate(prev => {
          if (prev && freshTemplates.some(t => t.id === prev.id)) return prev;
          const newDef = freshTemplates.find(t => t.name === 'welcome_msg') || freshTemplates[0] || null;
          setTemplateVariables(initTemplateVars(newDef));
          return newDef;
        });
      }
    } catch (e) {
      console.error('[Inbox] Error refreshing templates on modal open:', e);
    }
  };

  const handleSendTemplate = async () => {
    if (!selectedTemplate || !selectedConversation || sendingTemplate) return;

    setSendingTemplate(true);
    setAlertMsg(null);

    try {
      const varsToSend = { ...templateVariables };
      const custName = selectedConversation?.contact?.first_name ||
        selectedConversation?.contact?.name ||
        selectedConversation?.customer_name ||
        'Customer';
      if (!varsToSend.customer_name && selectedTemplate.name === 'welcome_msg') {
        varsToSend.customer_name = custName;
      }

      const payload = {
        templateId: selectedTemplate.id,
        templateName: selectedTemplate.name,
        language: selectedTemplate.language || 'en',
        variableMappings: varsToSend,
        headerMediaUrl: templateMediaUrl.trim() || undefined
      };

      const res = await inboxApi.sendTemplateMessage(selectedConversation.id, payload);
      if (res.data?.success) {
        const newMsg = res.data.data;
        shouldScrollBottomRef.current = true;
        setMessages(prev => addMessageSafely(prev, newMsg));
        setShowTemplateModal(false);
        setAlertMsg({
          type: 'success',
          text: `Template "${selectedTemplate.name}" dispatched successfully!`
        });

        // Update conversation in list
        setConversations(prev =>
          prev.map(c =>
            c.id === selectedConversation.id
              ? { ...c, last_message_text: `[Template: ${selectedTemplate.name}]`, last_message_at: new Date() }
              : c
          )
        );
      }
    } catch (err) {
      console.error('[Inbox] Template send error:', err);
      setAlertMsg({
        type: 'danger',
        text: err.response?.data?.error?.message || err.response?.data?.message || 'Failed to send template message.'
      });
    } finally {
      setSendingTemplate(false);
    }
  };

  // 6. Media Message Handler
  const handleSendMedia = async () => {
    if (!mediaUrl.trim() || !selectedConversation || sendingMedia) return;

    setSendingMedia(true);
    setAlertMsg(null);

    try {
      const payload = {
        mediaType,
        mediaUrl: mediaUrl.trim(),
        caption: mediaCaption.trim()
      };

      const res = await inboxApi.sendMediaMessage(selectedConversation.id, payload);
      if (res.data?.success) {
        const newMsg = res.data.data;
        shouldScrollBottomRef.current = true;
        setMessages(prev => addMessageSafely(prev, newMsg));
        setShowMediaModal(false);
        setMediaUrl('');
        setMediaCaption('');
        setAlertMsg({
          type: 'success',
          text: 'Media message sent successfully!'
        });
      }
    } catch (err) {
      console.error('[Inbox] Media send error:', err);
      setAlertMsg({
        type: 'danger',
        text: err.response?.data?.error?.message || err.response?.data?.message || 'Failed to send media message.'
      });
    } finally {
      setSendingMedia(false);
    }
  };

  // 7. Conversation Status & Assignment Actions
  const handleAssignAgent = async (targetUserId) => {
    if (!selectedConversation) return;
    try {
      const res = await inboxApi.assignConversation(selectedConversation.id, targetUserId);
      if (res.data?.success) {
        setSelectedConversation(prev => ({
          ...prev,
          assigned_user_id: targetUserId ? Number(targetUserId) : null
        }));
        loadConversations(false);
      }
    } catch (err) {
      console.error('[Inbox] Assign error:', err);
    }
  };

  const handleToggleStatus = async () => {
    if (!selectedConversation) return;
    const isClosed = selectedConversation.status === 'closed';
    try {
      if (isClosed) {
        await inboxApi.reopenConversation(selectedConversation.id);
        setSelectedConversation(prev => ({ ...prev, status: 'open' }));
      } else {
        await inboxApi.closeConversation(selectedConversation.id);
        setSelectedConversation(prev => ({ ...prev, status: 'closed' }));
      }
      loadConversations(false);
    } catch (err) {
      console.error('[Inbox] Status toggle error:', err);
    }
  };

  const handleMarkUnread = async () => {
    if (!selectedConversation) return;
    try {
      await inboxApi.markUnread(selectedConversation.id);
      setSelectedConversation(prev => ({ ...prev, unread_count: 1 }));
      setConversations(prev =>
        prev.map(c => (c.id === selectedConversation.id ? { ...c, unread_count: 1 } : c))
      );
      window.dispatchEvent(new CustomEvent('inbox:unread_count_changed'));
      loadStats();
      loadConversations(false);
    } catch (err) {
      console.error('[Inbox] Mark unread error:', err);
    }
  };

  const handleDeleteConversation = async () => {
    if (!selectedConversation) return;
    setDeletingConversation(true);
    try {
      await inboxApi.deleteConversation(selectedConversation.id);
      setSelectedConversation(null);
      setShowDeleteModal(false);
      loadConversations(false);
      loadStats();
    } catch (err) {
      console.error('[Inbox] Delete conversation error:', err);
      alert(err.response?.data?.message || 'Failed to delete conversation');
    } finally {
      setDeletingConversation(false);
    }
  };

  const handleLeadStatusChange = async (nextStatus) => {
    if (!selectedConversation || !nextStatus || updatingLead) return;
    try {
      setUpdatingLead(true);
      const res = await leadsService.upsertFromInbox({
        contactId: selectedConversation.contact_id || selectedConversation.contact?.id || null,
        phone: selectedConversation.customer_phone,
        name: selectedConversation.contact?.name || selectedConversation.customer_phone,
        email: selectedConversation.contact?.email || null,
        source: 'WhatsApp',
        status: nextStatus,
        assignedTo: selectedConversation.assigned_user_id || null
      });
      if (res.data?.success && res.data.data) {
        const isNew = !conversationLead;
        setConversationLead(res.data.data);
        setAlertMsg({
          type: 'success',
          text: isNew
            ? `Added "${res.data.data.name}" to Lead Manager!`
            : `Updated lead status in Lead Manager.`
        });
      }
    } catch (err) {
      setAlertMsg({
        type: 'danger',
        text: err.response?.data?.error?.message || err.message || 'Failed to sync lead status.'
      });
    } finally {
      setUpdatingLead(false);
    }
  };

  // 8. CRM Notes & Tags Actions
  const handleAddNote = async (e) => {
    e.preventDefault();
    if (!newNote.trim() || !selectedConversation) return;

    try {
      const res = await inboxApi.addNote(selectedConversation.id, newNote);
      if (res.data?.success) {
        setNotes(prev => [res.data.data, ...prev]);
        setNewNote('');
      }
    } catch (err) {
      console.error('[Inbox] Note error:', err);
    }
  };

  const handleAddTag = async () => {
    if (!newTagInput.trim() || !selectedConversation?.contact) return;
    const currentTags = selectedConversation.contact.tags || [];
    if (currentTags.includes(newTagInput.trim())) return;

    const updatedTags = [...currentTags, newTagInput.trim()];
    try {
      await inboxApi.updateContact(selectedConversation.id, { tags: updatedTags });
      setSelectedConversation(prev => ({
        ...prev,
        contact: { ...prev.contact, tags: updatedTags }
      }));
      setNewTagInput('');
    } catch (err) {
      console.error('[Inbox] Tag error:', err);
    }
  };

  const handleRemoveTag = async (tagToRemove) => {
    if (!selectedConversation?.contact) return;
    const updatedTags = (selectedConversation.contact.tags || []).filter(t => t !== tagToRemove);
    try {
      await inboxApi.updateContact(selectedConversation.id, { tags: updatedTags });
      setSelectedConversation(prev => ({
        ...prev,
        contact: { ...prev.contact, tags: updatedTags }
      }));
    } catch (err) {
      console.error('[Inbox] Remove tag error:', err);
    }
  };

  // Format Helpers
  const formatTime = (dateStr) => {
    if (!dateStr) return '';
    let d = new Date(dateStr);
    if (typeof dateStr === 'string' && !dateStr.endsWith('Z') && !dateStr.includes('+')) {
      d = new Date(dateStr.replace(' ', 'T') + 'Z');
    }
    if (isNaN(d.getTime())) return '';

    const now = new Date();
    const isToday = d.toDateString() === now.toDateString();
    if (isToday) {
      return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    }
    const yesterday = new Date(now);
    yesterday.setDate(now.getDate() - 1);
    if (d.toDateString() === yesterday.toDateString()) {
      return 'Yesterday';
    }
    const isThisYear = d.getFullYear() === now.getFullYear();
    if (isThisYear) {
      return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
    }
    return d.toLocaleDateString([], { month: '2-digit', day: '2-digit', year: '2-digit' });
  };

  const formatWindowRemaining = (ms) => {
    if (!ms || ms <= 0) return 'Expired';
    const hours = Math.floor(ms / (1000 * 60 * 60));
    const mins = Math.floor((ms % (1000 * 60 * 60)) / (1000 * 60));
    return `${hours}h ${mins}m left`;
  };

  const copyPhoneNumber = (phone) => {
    if (!phone) return;
    navigator.clipboard?.writeText(phone);
    setCopiedPhone(true);
    setTimeout(() => setCopiedPhone(false), 2000);
  };

  // Get avatar initial: First capital letter of name or channel name (NEVER raw digits)
  const getAvatarLetter = (name, fallback = '') => {
    const clean = String(name || '').trim();
    const match = clean.match(/[a-zA-Z]/);
    if (match) {
      return match[0].toUpperCase();
    }
    const fbClean = String(fallback || '').trim();
    const fbMatch = fbClean.match(/[a-zA-Z]/);
    if (fbMatch) {
      return fbMatch[0].toUpperCase();
    }
    return <i className="bi bi-person-fill"></i>;
  };

  return (
    <div className="inbox-page-container">
      {/* Top Notification Toast */}
      {alertMsg && (
        <div
          className={`alert alert-${alertMsg.type} alert-dismissible fade show m-2 py-2 px-3 shadow-sm border-0`}
          role="alert"
          style={{ position: 'absolute', top: 10, left: '50%', transform: 'translateX(-50%)', zIndex: 1050, minWidth: '320px' }}
        >
          <div className="d-flex align-items-center justify-content-between">
            <span className="small fw-medium">{alertMsg.text}</span>
            <button type="button" className="btn-close py-2" onClick={() => setAlertMsg(null)}></button>
          </div>
        </div>
      )}

      {/* Main 3-Column Authentic WhatsApp Web Layout */}
      <div className="inbox-wrapper">
        {/* ==================================================================
            LEFT COLUMN: Conversations List & Filters
            ================================================================== */}
        <div className="inbox-sidebar" onWheel={handleSidebarWheel}>
          {/* Header & Account Selection */}
          <div className="inbox-sidebar-header">
            <div className="inbox-sidebar-toprow">
              <div className="inbox-brand-badge">
                <div className="inbox-brand-icon">
                  <i className="bi bi-whatsapp"></i>
                </div>
                <div>
                  <div className="inbox-brand-title">WhatsApp Inbox</div>
                  <div className="inbox-brand-subtitle">
                    {stats?.all ?? conversations.length} Chat{(stats?.all ?? conversations.length) === 1 ? '' : 's'} • {stats?.unread ?? 0} Unread
                  </div>
                </div>
              </div>
              <button
                type="button"
                className="inbox-refresh-btn"
                onClick={() => {
                  loadConversations(true, selectedAccountIdRef.current);
                  loadStats(selectedAccountIdRef.current);
                }}
                title="Refresh Conversations"
              >
                <i className={`bi bi-arrow-clockwise ${loadingConversations ? 'spin' : ''}`}></i>
              </button>
            </div>

            {/* Search Input */}
            <div className="inbox-search-box">
              <i className="bi bi-search search-icon"></i>
              <input
                type="text"
                className="inbox-search-input"
                placeholder="Search or start new chat..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              {searchQuery && (
                <button
                  type="button"
                  className="inbox-search-clear"
                  onClick={() => setSearchQuery('')}
                  title="Clear search"
                >
                  <i className="bi bi-x-circle-fill"></i>
                </button>
              )}
            </div>
          </div>

          {/* Filter Chips Bar */}
          <div className="inbox-filters-bar">
            <div className="inbox-chips-scroll">
              <button
                type="button"
                className={`filter-chip ${filter === 'all' ? 'active' : ''}`}
                onClick={() => setFilter('all')}
              >
                All ({stats?.total ?? conversations.length})
              </button>
              <button
                type="button"
                className={`filter-chip ${filter === 'unread' ? 'active' : ''}`}
                onClick={() => setFilter('unread')}
              >
                Unread ({stats?.unread ?? 0})
              </button>
              <button
                type="button"
                className={`filter-chip ${filter === 'assigned_to_me' ? 'active' : ''}`}
                onClick={() => setFilter('assigned_to_me')}
              >
                Mine ({stats?.assignedToMe ?? 0})
              </button>
              {!isAgent && (
                <button
                  type="button"
                  className={`filter-chip ${filter === 'unassigned' ? 'active' : ''}`}
                  onClick={() => setFilter('unassigned')}
                >
                  Unassigned ({stats?.unassigned ?? 0})
                </button>
              )}
            </div>
            <button type="button" className="inbox-filter-menu-btn" title="Filter options">
              <i className="bi bi-funnel"></i>
            </button>
          </div>

          {/* Conversations Scrollable List */}
          <div className="conversation-list" ref={conversationListRef} onScroll={handleConversationScroll}>
            {loadingConversations && conversations.length === 0 ? (
              <div className="p-4 text-center text-muted">
                <div className="spinner-border spinner-border-sm text-success me-2" role="status"></div>
                <span className="small">Loading chats...</span>
              </div>
            ) : conversations.length === 0 ? (
              <div className="p-5 text-center text-muted">
                <div className="mb-2">
                  <i className="bi bi-chat-square-text text-secondary opacity-50" style={{ fontSize: '2.4rem' }}></i>
                </div>
                <div className="fw-semibold text-dark small">No conversations found</div>
                <div className="text-secondary small mt-1" style={{ fontSize: '0.76rem' }}>
                  Customer messages received via WhatsApp will automatically sync here.
                </div>
              </div>
            ) : (
              <>
                {conversations.map((c) => {
                  const isActive = selectedConversation?.id === c.id;
                  const hasUnread = Boolean(c.unread_count && c.unread_count > 0);
                  const unreadCount = c.unread_count || 0;
                  const contactName = c.contact?.name && c.contact?.name !== c.customer_phone
                    ? c.contact.name
                    : (c.customer_name || c.customer_phone || 'WhatsApp Customer');
                  
                  const rawSnippet = c.last_message_text || 'No message preview';
                  const displaySnippet = rawSnippet === '[unsupported message]' ? '[Unsupported message]' : rawSnippet;

                  return (
                    <div
                      key={c.id}
                      className={`conversation-item ${isActive ? 'active' : ''} ${hasUnread ? 'has-unread' : ''}`}
                      onClick={() => {
                        setSelectedConversation(c);
                        if (c.unread_count > 0) {
                          inboxApi.markRead(c.id).catch(console.error);
                          setConversations(prev =>
                            prev.map(item => (item.id === c.id ? { ...item, unread_count: 0 } : item))
                          );
                          window.dispatchEvent(new CustomEvent('inbox:unread_count_changed'));
                          loadStats();
                        }
                      }}
                    >
                      {/* Avatar with 24h Window Indicator */}
                      <div className="conversation-avatar-wrapper">
                        <div className="conversation-avatar">
                          {getAvatarLetter(contactName, c.whatsapp_account?.display_name)}
                        </div>
                        <span
                          className={`window-indicator-dot ${c.is_window_open ? 'active' : 'expired'}`}
                          title={c.is_window_open ? '24h Service Window Active' : '24h Window Expired'}
                        ></span>
                      </div>

                      {/* Metadata & Preview */}
                      <div className="conversation-info">
                        <div className="conversation-header-row">
                          <span className="conversation-name d-flex align-items-center gap-1 overflow-hidden text-truncate">
                            <span className="text-truncate">{contactName}</span>
                          </span>
                          <span className={`conversation-time ${isActive || hasUnread ? 'text-green' : ''}`}>
                            {formatTime(c.last_message_at || c.updated_at)}
                          </span>
                        </div>
                        <div className="conversation-preview-row">
                          <div className="conversation-snippet-wrapper">
                            {c.whatsapp_account && (
                              <span
                                className="conversation-channel-tag"
                                title={`WhatsApp Account: ${c.whatsapp_account.display_name || c.whatsapp_account.phone_number}`}
                              >
                                <i className="bi bi-whatsapp"></i>
                                <span>{c.whatsapp_account.display_name || c.whatsapp_account.phone_number}</span>
                              </span>
                            )}
                            <span className="conversation-snippet">
                              {displaySnippet}
                            </span>
                          </div>
                          {unreadCount > 0 && (
                            <span className="conversation-unread-badge">{unreadCount}</span>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
                {loadingMoreConversations && (
                  <div className="text-center py-2 text-muted">
                    <div className="spinner-border spinner-border-sm text-success me-1" role="status"></div>
                    <span className="small" style={{ fontSize: '0.72rem' }}>Loading more...</span>
                  </div>
                )}
              </>
            )}
          </div>
        </div>

        {/* ==================================================================
            MIDDLE COLUMN: Chat Window
            ================================================================== */}
        <div className={`inbox-chat ${selectedConversation ? 'mobile-active' : ''}`} onWheel={handleChatWheel}>
          {selectedConversation ? (
            <>
              {/* Chat Top Header */}
              <div className="chat-header">
                <div className="d-flex align-items-center min-w-0" style={{ minWidth: 0, flex: 1, overflow: 'hidden' }}>
                  {/* Mobile Back Button */}
                  <button
                    type="button"
                    className="btn btn-sm btn-light border-0 d-md-none me-2 p-1 flex-shrink-0"
                    onClick={() => setSelectedConversation(null)}
                  >
                    <i className="bi bi-arrow-left fs-5"></i>
                  </button>

                  <div className="chat-header-user" onClick={() => setShowCrmPanel(!showCrmPanel)} title="Click to toggle customer details">
                    <div className="chat-header-avatar">
                      {getAvatarLetter(
                        selectedConversation.contact?.name && selectedConversation.contact?.name !== selectedConversation.customer_phone
                          ? selectedConversation.contact.name
                          : (selectedConversation.whatsapp_account?.display_name || selectedConversation.contact?.name),
                        selectedConversation.whatsapp_account?.display_name
                      )}
                    </div>
                    <div className="chat-header-info">
                      <div className="chat-header-title d-flex align-items-center gap-2">
                        <span>{selectedConversation.contact?.name || selectedConversation.customer_phone}</span>
                        {selectedConversation.contact?.name && selectedConversation.contact.name !== selectedConversation.customer_phone && (
                          <span className="text-muted fw-normal small" style={{ fontSize: '0.78rem' }}>
                            ({selectedConversation.customer_phone})
                          </span>
                        )}
                      </div>
                      <div className="chat-header-subtitle">
                        {selectedConversation.whatsapp_account && (
                          <span
                            className="badge bg-success-subtle text-success border border-success-subtle py-0 px-1 d-inline-flex align-items-center gap-1 flex-shrink-0"
                            style={{ fontSize: '0.72rem', fontWeight: 600 }}
                            title="WhatsApp Account"
                          >
                            <i className="bi bi-whatsapp"></i>
                            <span>{selectedConversation.whatsapp_account.display_name || 'WhatsApp'}</span>
                            <span className="text-secondary small">({selectedConversation.whatsapp_account.phone_number})</span>
                          </span>
                        )}
                        <span>•</span>
                        {selectedConversation.assigned_user ? (
                          <span className="text-secondary">Agent: {selectedConversation.assigned_user.name}</span>
                        ) : (
                          <span className="text-warning">Unassigned</span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Header Action Buttons */}
                <div className="chat-header-actions">
                  {/* Service Window Badge */}
                  <span
                    className={`service-window-badge ${selectedConversation.is_window_open ? 'open' : 'expired'}`}
                    title={selectedConversation.is_window_open ? '24h Service Window is currently open for direct two-way messaging' : '24h Window is closed. Meta policy requires approved templates.'}
                  >
                    <i className={`bi ${selectedConversation.is_window_open ? 'bi-clock-fill text-success' : 'bi-lock-fill text-warning'}`}></i>
                    {selectedConversation.is_window_open
                      ? `24h Window: ${formatWindowRemaining(selectedConversation.window_remaining_ms)}`
                      : 'Window Closed'}
                  </span>

                  {/* Send Template Button */}
                  <button
                    className="btn btn-sm btn-success d-flex align-items-center gap-1 shadow-sm px-2 py-1 flex-shrink-0"
                    onClick={handleOpenTemplateModal}
                    title="Send Meta-Approved WhatsApp Template"
                  >
                    <i className="bi bi-lightning-charge-fill"></i>
                    <span className="d-none d-sm-inline fw-semibold">Template</span>
                  </button>

                  {/* Toggle CRM Details Sidebar */}
                  <button
                    className={`btn btn-sm ${showCrmPanel ? 'btn-outline-success active' : 'btn-outline-secondary'} d-flex align-items-center gap-1 px-2 py-1 flex-shrink-0`}
                    onClick={() => setShowCrmPanel(!showCrmPanel)}
                    title="Toggle Customer Information Panel"
                  >
                    <i className="bi bi-person-lines-fill"></i>
                    <span className="d-none d-lg-inline">Contact Info</span>
                  </button>
                </div>
              </div>

              {/* Expired Window Alert Banner (Sticky right above messages) */}
              {!selectedConversation.is_window_open && (
                <div className="service-window-banner">
                  <div className="service-window-banner-content">
                    <i className="bi bi-shield-lock-fill text-warning fs-5 flex-shrink-0"></i>
                    <div className="service-window-banner-text">
                      <strong>24-Hour Customer Care Window Closed.</strong> Free-form text messages are locked by Meta policy. Send an approved template to re-open.
                    </div>
                  </div>
                  <button
                    className="btn btn-sm btn-warning fw-semibold ms-2 text-dark shadow-sm px-3 flex-shrink-0"
                    onClick={handleOpenTemplateModal}
                  >
                    Choose Template
                  </button>
                </div>
              )}

              {/* Message History Feed */}
              <div className="chat-messages-container" ref={chatMessagesRef} onScroll={handleChatScroll}>
                <div className="chat-messages-thread">
                  {loadingOlderMessages && (
                    <div className="text-center py-2">
                      <div className="spinner-border spinner-border-sm text-success me-2" role="status"></div>
                      <span className="small text-secondary" style={{ fontSize: '0.75rem' }}>Loading earlier messages...</span>
                    </div>
                  )}
                  {!hasMoreMessages && uniqueMessages.length >= 25 && (
                    <div className="text-center my-2">
                      <span className="badge bg-light text-secondary border px-2 py-1" style={{ fontSize: '0.68rem', fontWeight: 500 }}>
                        Start of conversation
                      </span>
                    </div>
                  )}
                  <div className="date-divider">
                    <span className="date-pill">
                      <i className="bi bi-lock-fill text-muted me-1"></i>
                      End-to-End Meta Cloud API Integration
                    </span>
                  </div>

                  {loadingMessages ? (
                    <div className="text-center py-5 text-muted">
                      <div className="spinner-border spinner-border-sm text-success me-2" role="status"></div>
                      <span className="small">Loading conversation history...</span>
                    </div>
                  ) : uniqueMessages.length === 0 ? (
                    <div className="text-center py-5 text-muted my-auto">
                      <div className="mb-2">
                        <i className="bi bi-chat-dots text-success opacity-75" style={{ fontSize: '2.5rem' }}></i>
                      </div>
                      <div className="fw-semibold text-dark">No messages in this chat yet</div>
                      <div className="small text-secondary mt-1">Send a message or template below to initiate communication.</div>
                    </div>
                  ) : (
                    uniqueMessages.map((m) => {
                      const isInbound = m.direction === 'INBOUND';
                      const isTemplate = m.message_type === 'template';

                      return (
                        <div
                          key={m.id || m.meta_message_id}
                          className={`message-row ${isInbound ? 'inbound' : 'outbound'}`}
                        >
                          <div className={`message-bubble ${isInbound ? 'inbound' : 'outbound'}`}>
                            {/* Template Header Badge */}
                            {isTemplate && (
                              <div className="template-badge">
                                <i className="bi bi-patch-check-fill text-success"></i>
                                Official Template
                              </div>
                            )}

                            {/* Media Preview if attached */}
                            {m.media_url && (
                              <div className="bubble-media-wrapper">
                                {m.message_type === 'image' || m.message_type === 'sticker' ? (
                                  <img
                                    src={m.media_url}
                                    alt="media"
                                    className="bubble-image-preview"
                                    onClick={() => window.open(m.media_url, '_blank')}
                                    title="Click to view full image"
                                  />
                                ) : m.message_type === 'video' ? (
                                  <video
                                    controls
                                    src={m.media_url}
                                    style={{ maxWidth: '260px', borderRadius: '8px', display: 'block' }}
                                  />
                                ) : m.message_type === 'audio' ? (
                                  <audio
                                    controls
                                    src={m.media_url}
                                    style={{ maxWidth: '260px', display: 'block' }}
                                  />
                                ) : (
                                  <div className="bubble-doc-card">
                                    <i className="bi bi-file-earmark-pdf-fill fs-3 text-danger"></i>
                                    <div className="min-w-0 flex-1">
                                      <div className="small fw-semibold text-truncate">
                                        Attached {m.message_type?.toUpperCase()}
                                      </div>
                                      <a
                                        href={m.media_url}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="small text-primary text-decoration-none"
                                      >
                                        <i className="bi bi-download me-1"></i>Download Document
                                      </a>
                                    </div>
                                  </div>
                                )}
                              </div>
                            )}

                            {/* Message Body Content */}
                            <div className="message-text">{m.message_body}</div>

                            {/* Template Mockup Action Buttons */}
                            {isTemplate && (
                              <div className="template-button-mockup">
                                <i className="bi bi-arrow-up-right-square"></i>
                                <span>Interactive Template</span>
                              </div>
                            )}

                            {/* Meta timestamp & status ticks */}
                            <div className="message-meta">
                              <span>{formatTime(m.created_at)}</span>
                              {!isInbound && (
                                <span className="ms-1">
                                  {m.message_status === 'read' ? (
                                    <i className="bi bi-check2-all tick-icon read" title="Read (Blue Ticks)"></i>
                                  ) : m.message_status === 'delivered' ? (
                                    <i className="bi bi-check2-all tick-icon delivered" title="Delivered (Double Ticks)"></i>
                                  ) : m.message_status === 'failed' ? (
                                    <i className="bi bi-exclamation-circle-fill tick-icon failed" title={m.failure_reason || 'Failed to deliver'}></i>
                                  ) : (
                                    <i className="bi bi-check tick-icon sent" title="Sent to WhatsApp"></i>
                                  )}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                  <div ref={messagesEndRef} />
                </div>
              </div>

              {/* Bottom Message Composer (WhatsApp Web Style) */}
              <div className="chat-composer">
                {/* Media Attachment Button */}
                <button
                  type="button"
                  className="composer-action-btn"
                  onClick={() => setShowMediaModal(true)}
                  disabled={!selectedConversation.is_window_open}
                  title={selectedConversation.is_window_open ? 'Attach Media / Document' : '24h Window closed'}
                >
                  <i className="bi bi-paperclip"></i>
                </button>

                {/* Quick Template Picker Shortcut */}
                <button
                  type="button"
                  className="composer-action-btn text-success"
                  onClick={handleOpenTemplateModal}
                  title="Choose & Send WhatsApp Template"
                >
                  <i className="bi bi-lightning-charge"></i>
                </button>

                {/* Input Textarea */}
                <div className="composer-input-wrapper">
                  <textarea
                    ref={textareaRef}
                    rows="1"
                    placeholder={
                      selectedConversation.is_window_open
                        ? 'Type a message... (Enter to send, Shift+Enter for newline)'
                        : '24-hour service window closed. Click Template icon to reply.'
                    }
                    value={inputText}
                    disabled={!selectedConversation.is_window_open || sending}
                    onChange={(e) => setInputText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        handleSendMessage();
                      }
                    }}
                  />
                </div>

                {/* Send Button */}
                <button
                  type="button"
                  className="btn-send-whatsapp"
                  onClick={handleSendMessage}
                  disabled={!inputText.trim() || sending || !selectedConversation.is_window_open}
                  title="Send Message"
                >
                  {sending ? (
                    <div className="spinner-border spinner-border-sm text-white" role="status"></div>
                  ) : (
                    <i className="bi bi-send-fill"></i>
                  )}
                </button>
              </div>
            </>
          ) : (
            /* Empty State when no conversation is selected */
            <div className="inbox-empty-state">
              <div className="inbox-empty-content">
                <div className="inbox-empty-icon-wrap">
                  <i className="bi bi-whatsapp"></i>
                </div>
                <h3 className="inbox-empty-title">DRT Life Sciences WhatsApp Live Chat</h3>
                <p className="inbox-empty-desc">
                  Select a conversation on the left to begin live two-way customer messaging, review previous chat histories, and dispatch official Meta-approved templates.
                </p>
                <div className="inbox-empty-badges">
                  <div className="inbox-empty-badge badge-meta">
                    <i className="bi bi-cloud"></i>
                    <span>Meta Cloud API Powered</span>
                  </div>
                  <div className="inbox-empty-badge badge-window">
                    <i className="bi bi-shield-check"></i>
                    <span>24h Window Tracking</span>
                  </div>
                </div>
              </div>
              {/* Bottom organic waves */}
              <div className="inbox-empty-wave">
                <svg viewBox="0 0 1440 320" fill="none" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="none">
                  <path d="M0,220 C280,260 520,140 820,200 C1100,260 1300,160 1440,180 L1440,320 L0,320 Z" fill="#22c55e" fillOpacity="0.07" />
                  <path d="M0,250 C320,180 600,280 920,210 C1180,150 1340,230 1440,210 L1440,320 L0,320 Z" fill="#10b981" fillOpacity="0.10" />
                  <path d="M0,280 C360,230 680,290 1020,240 C1240,200 1380,260 1440,250 L1440,320 L0,320 Z" fill="#059669" fillOpacity="0.08" />
                </svg>
              </div>
            </div>
          )}
        </div>

        {/* ==================================================================
            RIGHT COLUMN: Customer Details CRM Panel
            ================================================================== */}
        {selectedConversation && showCrmPanel && (
          <div className="inbox-crm">
            <div className="crm-header">
              <h6>Contact Details</h6>
              <button
                type="button"
                className="btn-close"
                onClick={() => setShowCrmPanel(false)}
                title="Close panel"
              ></button>
            </div>

            {/* Profile Summary Card */}
            <div className="crm-profile-card">
              <div className="crm-avatar">
                {getAvatarLetter(
                  selectedConversation.contact?.name && selectedConversation.contact?.name !== selectedConversation.customer_phone
                    ? selectedConversation.contact.name
                    : (selectedConversation.whatsapp_account?.display_name || selectedConversation.contact?.name),
                  selectedConversation.whatsapp_account?.display_name
                )}
                <span className="crm-verified-badge" title="WhatsApp Verified Contact">
                  <i className="bi bi-whatsapp"></i>
                </span>
              </div>
              <div className="crm-contact-name">
                {selectedConversation.contact?.name || selectedConversation.customer_phone}
              </div>
              <div
                className="crm-phone-chip cursor-pointer"
                onClick={() => copyPhoneNumber(selectedConversation.customer_phone)}
                title="Click to copy phone number"
                style={{ cursor: 'pointer' }}
              >
                <i className="bi bi-telephone"></i>
                <span>{selectedConversation.customer_phone}</span>
                <i className={`bi ${copiedPhone ? 'bi-check-lg text-success' : 'bi-copy'} ms-1`}></i>
              </div>

              {selectedConversation.contact?.email && (
                <div className="text-secondary small mt-1">
                  <i className="bi bi-envelope me-1"></i>
                  {selectedConversation.contact.email}
                </div>
              )}

              {/* Connected WhatsApp Channel & Name */}
              {selectedConversation.whatsapp_account && (
                <div className="mt-2 p-2 rounded-2 bg-light border text-start" style={{ fontSize: '0.78rem' }}>
                  <div className="text-muted small text-uppercase fw-semibold" style={{ fontSize: '0.64rem', letterSpacing: '0.5px' }}>
                    <i className="bi bi-whatsapp text-success me-1"></i>WhatsApp Channel
                  </div>
                  <div className="fw-bold text-dark mt-1">
                    {selectedConversation.whatsapp_account.display_name || 'WhatsApp Channel'}
                  </div>
                  <div className="text-muted font-monospace small" style={{ fontSize: '0.70rem' }}>
                    {selectedConversation.whatsapp_account.phone_number}
                  </div>
                </div>
              )}

              {/* Quick Actions (Call, Web Link) */}
              <div className="crm-quick-actions">
                <a
                  href={`https://wa.me/${selectedConversation.customer_phone.replace(/\D/g, '')}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="crm-action-btn-circle text-decoration-none"
                  title="Open in WhatsApp Web"
                >
                  <i className="bi bi-whatsapp"></i>
                </a>
                <a
                  href={`tel:${selectedConversation.customer_phone}`}
                  className="crm-action-btn-circle text-decoration-none"
                  title="Call Phone"
                >
                  <i className="bi bi-telephone-fill"></i>
                </a>
                {selectedConversation.contact?.email && (
                  <a
                    href={`mailto:${selectedConversation.contact.email}`}
                    className="crm-action-btn-circle text-decoration-none"
                    title="Send Email"
                  >
                    <i className="bi bi-envelope-fill"></i>
                  </a>
                )}
              </div>
            </div>

            {/* Quick Actions (Close/Reopen, Mark Unread) — Commented out */}
            {/*
            <div className="crm-section">
              <div className="crm-section-title">
                <span>Conversation Status</span>
                <span className={`badge ${selectedConversation.status === 'closed' ? 'bg-secondary' : 'bg-success'}`}>
                  {selectedConversation.status === 'closed' ? 'CLOSED' : 'OPEN'}
                </span>
              </div>
              <div className="d-grid gap-2">
                <button
                  className={`btn btn-sm ${selectedConversation.status === 'closed' ? 'btn-success' : 'btn-outline-danger'} d-flex align-items-center justify-content-center gap-1`}
                  onClick={handleToggleStatus}
                >
                  <i className={`bi ${selectedConversation.status === 'closed' ? 'bi-arrow-counterclockwise' : 'bi-check2-circle'}`}></i>
                  <span>{selectedConversation.status === 'closed' ? 'Reopen Conversation' : 'Close Conversation'}</span>
                </button>
                <button
                  className="btn btn-sm btn-outline-secondary d-flex align-items-center justify-content-center gap-1"
                  onClick={handleMarkUnread}
                >
                  <i className="bi bi-envelope-badge"></i>
                  <span>Mark as Unread</span>
                </button>
                {canDelete && (
                  <button
                    className="btn btn-sm btn-outline-danger d-flex align-items-center justify-content-center gap-1"
                    onClick={() => setShowDeleteModal(true)}
                    title="Permanently delete this conversation"
                  >
                    <i className="bi bi-trash3"></i>
                    <span>Delete Conversation</span>
                  </button>
                )}
              </div>
            </div>
            */}

            {/* Lead Manager Status & Deep Link */}
            <div className="crm-section">
              <div className="crm-section-title">
                <span>Lead</span>
                {conversationLead ? (
                  !isAgent && (
                    <Link
                      to={`/leads/${conversationLead.hash_id || conversationLead.id}`}
                      className="text-decoration-none fw-semibold d-inline-flex align-items-center gap-1"
                      style={{ color: '#059669', fontSize: '0.78rem', textTransform: 'none', letterSpacing: 0 }}
                    >
                      <span>Open lead</span>
                      <i className="bi bi-box-arrow-up-right"></i>
                    </Link>
                  )
                ) : (
                  <span className="small text-muted" style={{ fontSize: '0.72rem', textTransform: 'none', letterSpacing: 0 }}>
                    Add to Lead Manager
                  </span>
                )}
              </div>
              <select
                className="form-select form-select-sm"
                style={{ borderColor: '#22c55e', boxShadow: '0 0 0 2px rgba(34, 197, 94, 0.14)' }}
                value={conversationLead?.status || ''}
                disabled={updatingLead}
                onChange={(e) => handleLeadStatusChange(e.target.value)}
              >
                <option value="">{conversationLead ? 'Select lead status...' : 'Select status to add lead...'}</option>
                {LEAD_STATUS_OPTIONS.map((st) => (
                  <option key={st.value} value={st.value}>{st.label}</option>
                ))}
              </select>
            </div>

            {/* Agent Assignment */}
            <div className="crm-section">
              <div className="crm-section-title">
                <span>Assigned Agent</span>
                <i className="bi bi-person-badge text-muted"></i>
              </div>
              <select
                className="form-select form-select-sm"
                value={selectedConversation.assigned_user_id || ''}
                onChange={(e) => handleAssignAgent(e.target.value)}
                disabled={isAgent}
              >
                <option value="">Unassigned</option>
                {teamMembers.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>

            {/* Customer Tags Manager — Commented out */}
            {/*
            <div className="crm-section">
              <div className="crm-section-title">
                <span>Customer Tags</span>
                <i className="bi bi-tags text-muted"></i>
              </div>
              <div className="d-flex flex-wrap gap-1 mb-2">
                {(selectedConversation.contact?.tags || []).length === 0 ? (
                  <span className="small text-muted fst-italic">No tags added yet</span>
                ) : (
                  (selectedConversation.contact?.tags || []).map((tag, idx) => (
                    <span
                      key={idx}
                      className="badge bg-light text-dark border d-flex align-items-center gap-1 py-1 px-2"
                      style={{ fontSize: '0.74rem' }}
                    >
                      <i className="bi bi-tag-fill text-success" style={{ fontSize: '0.65rem' }}></i>
                      <span>{tag}</span>
                      <i
                        className="bi bi-x text-muted"
                        style={{ cursor: 'pointer' }}
                        onClick={() => handleRemoveTag(tag)}
                        title="Remove tag"
                      ></i>
                    </span>
                  ))
                )}
              </div>
              <div className="input-group input-group-sm">
                <input
                  type="text"
                  className="form-control"
                  placeholder="Add tag and press Enter..."
                  value={newTagInput}
                  onChange={(e) => setNewTagInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddTag();
                    }
                  }}
                />
                <button className="btn btn-outline-secondary" onClick={handleAddTag}>
                  Add
                </button>
              </div>
            </div>
            */}

            {/* Internal CRM Notes — Commented out */}
            {/*
            <div className="crm-section">
              <div className="crm-section-title">
                <span>Internal Notes ({notes.length})</span>
                <i className="bi bi-journal-text text-muted"></i>
              </div>
              <form onSubmit={handleAddNote} className="mb-2">
                <textarea
                  className="form-control form-control-sm mb-1"
                  rows="2"
                  placeholder="Write an internal note for team..."
                  value={newNote}
                  onChange={(e) => setNewNote(e.target.value)}
                ></textarea>
                <button
                  type="submit"
                  className="btn btn-sm btn-outline-success w-100"
                  disabled={!newNote.trim()}
                >
                  <i className="bi bi-plus-lg me-1"></i>Save Note
                </button>
              </form>

              <div className="notes-feed">
                {notes.length === 0 ? (
                  <div className="text-center py-3 text-muted small fst-italic">
                    No notes recorded for this customer.
                  </div>
                ) : (
                  notes.map((n) => (
                    <div key={n.id} className="note-card">
                      <div className="note-meta">
                        <span className="fw-semibold text-dark">{n.user_name || 'Agent'}</span>
                        <span>{formatTime(n.created_at)}</span>
                      </div>
                      <div className="text-secondary small">{n.note}</div>
                    </div>
                  ))
                )}
              </div>
            </div>
            */}
          </div>
        )}
      </div>

      {/* ==================================================================
          TEMPLATE SELECTOR MODAL (With Live Smartphone Mockup)
          ================================================================== */}
      {showTemplateModal && (
        <div className="modal show d-block" tabIndex="-1" style={{ background: 'rgba(0,0,0,0.5)', zIndex: 1060 }}>
          <div className="modal-dialog modal-dialog-centered modal-lg">
            <div className="modal-content border-0 shadow-lg" style={{ borderRadius: '16px', overflow: 'hidden' }}>
              <div className="modal-header bg-light border-bottom py-3">
                <h5 className="modal-title fw-bold text-dark d-flex align-items-center gap-2 mb-0 fs-6">
                  <div className="rounded-circle bg-success text-white d-flex align-items-center justify-content-center" style={{ width: '28px', height: '28px' }}>
                    <i className="bi bi-lightning-charge-fill" style={{ fontSize: '0.9rem' }}></i>
                  </div>
                  <span>Send Approved WhatsApp Template</span>
                </h5>
                <button
                  type="button"
                  className="btn-close"
                  onClick={() => setShowTemplateModal(false)}
                ></button>
              </div>

              <div className="modal-body p-4 bg-white">
                <div className="alert alert-info border-info-subtle py-2 small mb-3 d-flex align-items-center gap-2">
                  <i className="bi bi-info-circle-fill text-info fs-5"></i>
                  <div>
                    Approved WhatsApp templates can be dispatched at any time, even after the 24-hour customer service window has expired.
                  </div>
                </div>

                <div className="row g-3">
                  {/* Template Picker */}
                  {(() => {
                    const activeSenderAccId = getActiveConversationAccountId();
                    const activeSenderAccount = accounts.find(a => Number(a.id) === Number(activeSenderAccId)) ||
                      (selectedConversation ? {
                        id: activeSenderAccId,
                        display_name: selectedConversation.account_display_name || selectedConversation.channel_name || 'Active WhatsApp Channel',
                        phone_number: selectedConversation.account_phone_number || selectedConversation.channel_phone || ''
                      } : null);

                    return (
                      <div className="col-md-5">
                        <div className="d-flex align-items-center justify-content-between mb-2">
                          <label className="form-label fw-semibold small text-dark mb-0">Choose Template</label>
                          <span className="badge bg-light text-secondary border small">
                            {loadingTemplates && (
                              <span className="spinner-border spinner-border-sm me-1" style={{ width: '0.65rem', height: '0.65rem' }}></span>
                            )}
                            {filteredTemplates.length} Available
                          </span>
                        </div>

                        {/* Dedicated Sender Number Banner - Only templates for this number are shown */}
                        <div className="p-2 mb-2 rounded bg-light border d-flex align-items-center justify-content-between">
                          <div className="d-flex align-items-center gap-2 overflow-hidden">
                            <div className="rounded-circle bg-success text-white d-flex align-items-center justify-content-center flex-shrink-0" style={{ width: '28px', height: '28px', fontSize: '0.85rem' }}>
                              <i className="bi bi-whatsapp"></i>
                            </div>
                            <div className="overflow-hidden">
                              <div className="fw-bold text-dark text-truncate small" style={{ fontSize: '0.82rem', lineHeight: '1.2' }}>
                                {activeSenderAccount?.display_name || activeSenderAccount?.verified_name || activeSenderAccount?.account_name || 'Active Channel'}
                              </div>
                              <div className="text-muted text-truncate font-monospace" style={{ fontSize: '0.72rem' }}>
                                {activeSenderAccount?.phone_number || ''}
                              </div>
                            </div>
                          </div>
                          <span className="badge bg-success-subtle text-success border border-success-subtle flex-shrink-0" style={{ fontSize: '0.65rem' }}>
                            Sender Number
                          </span>
                        </div>

                        {/* Search Input */}
                        <div className="mb-2">
                          <div className="input-group input-group-sm">
                            <span className="input-group-text bg-white border-end-0 text-muted"><i className="bi bi-search"></i></span>
                            <input
                              type="text"
                              className="form-control form-control-sm border-start-0 ps-0"
                              style={{ fontSize: '0.82rem' }}
                              placeholder="Search templates..."
                              value={templateSearchTerm}
                              onChange={(e) => setTemplateSearchTerm(e.target.value)}
                            />
                            {templateSearchTerm && (
                              <button
                                className="btn btn-outline-secondary btn-sm"
                                type="button"
                                onClick={() => setTemplateSearchTerm('')}
                              >
                                <i className="bi bi-x"></i>
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="list-group rounded-3 border" style={{ maxHeight: '300px', overflowY: 'auto' }}>
                          {filteredTemplates.length === 0 ? (
                            <div className="p-4 text-center text-muted small">
                              <i className="bi bi-card-text fs-3 d-block mb-1 text-secondary opacity-50"></i>
                              {loadingTemplates
                                ? 'Loading approved templates...'
                                : `No approved templates found for ${activeSenderAccount?.display_name || activeSenderAccount?.phone_number || 'this number'}.`}
                            </div>
                          ) : (
                            filteredTemplates.map((t) => (
                              <button
                                key={t.id}
                                type="button"
                                className={`list-group-item list-group-item-action py-2 ${selectedTemplate?.id === t.id ? 'active' : ''}`}
                                onClick={() => {
                                  setSelectedTemplate(t);
                                  setTemplateVariables(initTemplateVars(t));
                                  setTemplateMediaUrl('');
                                }}
                              >
                                <div className="fw-bold small">{t.name}</div>
                                <div className="d-flex justify-content-between align-items-center small mt-1">
                                  <span className="opacity-75">{t.category}</span>
                                  <div className="d-flex align-items-center gap-1">
                                    {t.language && (
                                      <span className={`badge ${selectedTemplate?.id === t.id ? 'bg-light text-dark' : 'bg-secondary-subtle text-secondary'}`} style={{ fontSize: '0.65rem' }}>
                                        {t.language}
                                      </span>
                                    )}
                                    <span className={`badge ${selectedTemplate?.id === t.id ? 'bg-white text-dark' : 'bg-success-subtle text-success'}`}>
                                      Approved
                                    </span>
                                  </div>
                                </div>
                              </button>
                            ))
                          )}
                        </div>
                      </div>
                    );
                  })()}

                  {/* Template Live Preview & Dynamic Variables */}
                  <div className="col-md-7">
                    {selectedTemplate ? (
                      <div>
                        <label className="form-label fw-semibold small text-dark mb-1">WhatsApp Message Preview</label>
                        <div className="template-modal-preview mb-3">
                          <div className="template-smartphone-card">
                            <div className="d-flex align-items-center justify-content-between mb-1">
                              <span className="badge bg-success text-white small" style={{ fontSize: '0.65rem' }}>
                                <i className="bi bi-whatsapp me-1"></i>Official Template
                              </span>
                              <span className="small text-muted" style={{ fontSize: '0.7rem' }}>
                                {selectedTemplate.language}
                              </span>
                            </div>
                            <div className="small text-dark font-monospace" style={{ whiteSpace: 'pre-wrap', fontSize: '0.86rem' }}>
                              {(() => {
                                let rendered = selectedTemplate.body_text || selectedTemplate.components_json || 'Template content';
                                Object.entries(templateVariables).forEach(([key, val]) => {
                                  if (val) {
                                    rendered = rendered.replace(new RegExp(`\\{\\{${key}\\}\\}`, 'g'), val);
                                  }
                                });
                                return rendered;
                              })()}
                            </div>
                          </div>
                        </div>

                        {/* Header Media Upload / Server Library (if template uses IMAGE/VIDEO/DOCUMENT header) */}
                        {(() => {
                          const comps = Array.isArray(selectedTemplate.components)
                            ? selectedTemplate.components
                            : (typeof selectedTemplate.components === 'string' ? JSON.parse(selectedTemplate.components || '[]') : []);
                          const hComp = comps.find(c => (c.type || '').toUpperCase() === 'HEADER');
                          const hFormat = (hComp?.format || '').toUpperCase();
                          if (!['IMAGE', 'VIDEO', 'DOCUMENT'].includes(hFormat)) return null;

                          return (
                            <div className="mb-3">
                              <TemplateMediaSelector
                                format={hFormat}
                                value={templateMediaUrl}
                                onChange={setTemplateMediaUrl}
                                onUploadingChange={setTemplateMediaUploading}
                                compact
                              />
                            </div>
                          );
                        })()}

                        {/* Dynamic Variable Inputs */}
                        {(() => {
                          const comps = Array.isArray(selectedTemplate.components)
                            ? selectedTemplate.components
                            : (typeof selectedTemplate.components === 'string' ? JSON.parse(selectedTemplate.components || '[]') : []);
                          const bodyComp = comps.find(c => (c.type || '').toUpperCase() === 'BODY');
                          const text = selectedTemplate.body_text || bodyComp?.text || '';
                          const placeholders = Array.from(new Set((text.match(/\{\{([a-zA-Z0-9_]+)\}\}/g) || []).map(p => p.replace(/[{}]/g, ''))));

                          if (placeholders.length === 0 && selectedTemplate.name === 'welcome_msg') {
                            placeholders.push('customer_name');
                          }

                          if (placeholders.length === 0) {
                            return (
                              <div className="bg-light p-2 rounded border small text-muted">
                                <i className="bi bi-info-circle me-1"></i> No dynamic variables required for this template.
                              </div>
                            );
                          }

                          return (
                            <div className="bg-light p-3 rounded-3 border">
                              <div className="small fw-bold text-dark mb-2">Dynamic Template Variables:</div>
                              <div className="row g-2">
                                {placeholders.map((ph) => (
                                  <div key={ph} className="col-12 col-md-6">
                                    <label className="form-label mb-1 small text-muted" style={{ fontSize: '0.74rem' }}>
                                      <code>{`{{${ph}}}`}</code>
                                    </label>
                                    <input
                                      type="text"
                                      className="form-control form-control-sm"
                                      placeholder={ph === 'customer_name' ? (selectedConversation?.contact?.first_name || 'Customer Name') : `Value for ${ph}`}
                                      value={templateVariables[ph] !== undefined ? templateVariables[ph] : ''}
                                      onChange={(e) => setTemplateVariables({ ...templateVariables, [ph]: e.target.value })}
                                    />
                                  </div>
                                ))}
                              </div>
                            </div>
                          );
                        })()}
                      </div>
                    ) : (
                      <div className="text-center py-5 text-muted small">
                        Select a template on the left to customize variables.
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <div className="modal-footer bg-light border-top py-2 px-3">
                <button
                  type="button"
                  className="btn btn-sm btn-outline-secondary"
                  onClick={() => setShowTemplateModal(false)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-success fw-semibold px-3"
                  onClick={handleSendTemplate}
                  disabled={!selectedTemplate || sendingTemplate || templateMediaUploading}
                >
                  {sendingTemplate ? (
                    <>
                      <span className="spinner-border spinner-border-sm me-1"></span>
                      Dispatching...
                    </>
                  ) : (
                    <>
                      <i className="bi bi-send-fill me-1"></i>
                      Send WhatsApp Template
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================================================================
          MEDIA ATTACHMENT MODAL
          ================================================================== */}
      {showMediaModal && (
        <div className="modal show d-block" tabIndex="-1" style={{ background: 'rgba(0,0,0,0.5)', zIndex: 1060 }}>
          <div className="modal-dialog modal-dialog-centered">
            <div className="modal-content border-0 shadow-lg" style={{ borderRadius: '16px', overflow: 'hidden' }}>
              <div className="modal-header bg-light border-bottom py-3">
                <h5 className="modal-title fw-bold text-dark d-flex align-items-center gap-2 mb-0 fs-6">
                  <div className="rounded-circle bg-success text-white d-flex align-items-center justify-content-center" style={{ width: '28px', height: '28px' }}>
                    <i className="bi bi-paperclip" style={{ fontSize: '0.9rem' }}></i>
                  </div>
                  <span>Send Media Attachment</span>
                </h5>
                <button type="button" className="btn-close" onClick={() => setShowMediaModal(false)}></button>
              </div>
              <div className="modal-body p-4 bg-white">
                <div className="mb-3">
                  <label className="form-label small fw-semibold text-dark">Media Type</label>
                  <select
                    className="form-select form-select-sm"
                    value={mediaType}
                    onChange={(e) => setMediaType(e.target.value)}
                  >
                    <option value="image">Image (JPEG, PNG)</option>
                    <option value="document">Document (PDF)</option>
                    <option value="video">Video (MP4)</option>
                    <option value="audio">Audio (MP3, OGG)</option>
                  </select>
                </div>
                <div className="mb-3">
                  {['image', 'video', 'document'].includes(mediaType) ? (
                    <TemplateMediaSelector
                      format={mediaType.toUpperCase()}
                      value={mediaUrl}
                      onChange={setMediaUrl}
                      onUploadingChange={setMediaUploading}
                      compact
                    />
                  ) : (
                    <>
                      <label className="form-label small fw-semibold text-dark">Public Media URL / S3 Link</label>
                      <input
                        type="url"
                        className="form-control form-control-sm"
                        placeholder="https://example.com/assets/audio.mp3"
                        value={mediaUrl}
                        onChange={(e) => setMediaUrl(e.target.value)}
                      />
                      <div className="form-text small">Ensure the URL is publicly reachable by Meta servers.</div>
                    </>
                  )}
                </div>
                <div className="mb-3">
                  <label className="form-label small fw-semibold text-dark">Caption (Optional)</label>
                  <input
                    type="text"
                    className="form-control form-control-sm"
                    placeholder="e.g. Here is our festive catalogue"
                    value={mediaCaption}
                    onChange={(e) => setMediaCaption(e.target.value)}
                  />
                </div>
              </div>
              <div className="modal-footer bg-light border-top py-2 px-3">
                <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => setShowMediaModal(false)}>
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-success fw-semibold px-3"
                  onClick={handleSendMedia}
                  disabled={!mediaUrl.trim() || sendingMedia || mediaUploading}
                >
                  {sendingMedia ? (
                    <>
                      <span className="spinner-border spinner-border-sm me-1"></span>
                      Sending Media...
                    </>
                  ) : (
                    <>
                      <i className="bi bi-send-fill me-1"></i>
                      Send Media
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Delete Conversation Confirmation Modal */}
      {showDeleteModal && (
        <div className="modal show d-block" tabIndex="-1" style={{ backgroundColor: 'rgba(15, 23, 42, 0.5)', zIndex: 1070 }}>
          <div className="modal-dialog modal-dialog-centered">
            <div className="modal-content border-0 shadow-lg" style={{ borderRadius: '16px', overflow: 'hidden' }}>
              <div className="modal-header border-bottom py-3 px-4 bg-light">
                <div className="d-flex align-items-center gap-2 text-danger">
                  <i className="bi bi-trash3-fill fs-5"></i>
                  <h5 className="modal-title fw-bold text-dark fs-6 mb-0">Delete Conversation?</h5>
                </div>
                <button type="button" className="btn-close" onClick={() => setShowDeleteModal(false)}></button>
              </div>
              <div className="modal-body p-4">
                <p className="mb-2 text-dark">
                  Are you sure you want to permanently delete the conversation with{' '}
                  <strong className="text-primary">
                    {selectedConversation?.contact?.name || selectedConversation?.customer_phone || 'this contact'}
                  </strong>?
                </p>
                <div className="alert alert-danger py-2 px-3 small d-flex align-items-center gap-2 mb-0">
                  <i className="bi bi-exclamation-triangle-fill fs-6 flex-shrink-0"></i>
                  <span>This action cannot be undone. All messages, notes, and audit history for this conversation will be permanently removed.</span>
                </div>
              </div>
              <div className="modal-footer bg-light border-top py-2 px-3">
                <button
                  type="button"
                  className="btn btn-sm btn-outline-secondary px-3"
                  onClick={() => setShowDeleteModal(false)}
                  disabled={deletingConversation}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-danger px-3 d-flex align-items-center gap-1 fw-semibold"
                  onClick={handleDeleteConversation}
                  disabled={deletingConversation}
                >
                  {deletingConversation ? (
                    <>
                      <span className="spinner-border spinner-border-sm me-1" role="status" aria-hidden="true"></span>
                      <span>Deleting...</span>
                    </>
                  ) : (
                    <>
                      <i className="bi bi-trash3 me-1"></i>
                      <span>Delete Permanently</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
