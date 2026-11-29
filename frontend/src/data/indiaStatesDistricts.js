/**
 * Shared India States / UTs -> Districts lookup and Lead Manager status/source metadata.
 */

export const LEAD_STATUS_OPTIONS = [
  { value: 'new_lead', label: 'New Lead', color: '#2563eb', bg: '#dbeafe' },
  { value: 'followup', label: 'Followup', color: '#b45309', bg: '#fef3c7' },
  { value: 'converted', label: 'Converted', color: '#ffffff', bg: '#16a34a' },
  { value: 'not_interested', label: 'Not Interested', color: '#475569', bg: '#e2e8f0' },
  { value: 'dead_lead', label: 'Dead Lead', color: '#ffffff', bg: '#dc2626' },
  { value: 'callback_requested', label: 'Callback Requested', color: '#ffffff', bg: '#f97316' },
  { value: 'grey_lead', label: 'Grey Lead', color: '#ffffff', bg: '#94a3b8' },
  { value: 'contacted', label: 'Contacted', color: '#0891b2', bg: '#cffafe' },
  { value: 'qualified', label: 'Qualified', color: '#7c3aed', bg: '#ede9fe' },
  { value: 'lost', label: 'Lost', color: '#ffffff', bg: '#dc2626' }
];

export const LEAD_SOURCE_OPTIONS = [
  'Facebook',
  'WhatsApp',
  'Instagram',
  'Website',
  'Referral',
  'IndiaMART',
  'TradeIndia',
  'Walk-in',
  'Cold Call',
  'Manual',
  'Other'
];

export function getLeadStatusMeta(status) {
  const key = String(status || 'new_lead').toLowerCase();
  return (
    LEAD_STATUS_OPTIONS.find((s) => s.value === key) || {
      value: key,
      label: key.replace(/_/g, ' ').replace(/\b\w/g, (m) => m.toUpperCase()),
      color: '#334155',
      bg: '#e2e8f0'
    }
  );
}

export const INDIA_STATES_DISTRICTS = {
  'Andhra Pradesh': ['Anantapur', 'Chittoor', 'East Godavari', 'Guntur', 'Krishna', 'Kurnool', 'Nellore', 'Prakasam', 'Srikakulam', 'Tirupati', 'Vijayawada', 'Visakhapatnam', 'Vizianagaram', 'West Godavari'],
  'Arunachal Pradesh': ['Itanagar', 'Tawang', 'Ziro', 'Pasighat', 'Naharlagun'],
  'Assam': ['Cachar', 'Dibrugarh', 'Guwahati', 'Jorhat', 'Kamrup', 'Nagaon', 'Sivasagar', 'Sonitpur', 'Tinsukia'],
  'Bihar': ['Araria', 'Aurangabad', 'Begusarai', 'Bhagalpur', 'Bhojpur', 'Darbhanga', 'Gaya', 'Katihar', 'Muzaffarpur', 'Nalanda', 'Patna', 'Purnia', 'Rohtas', 'Samastipur', 'Saran', 'Vaishali'],
  'Chhattisgarh': ['Bilaspur', 'Durg', 'Korba', 'Raigarh', 'Raipur', 'Rajnandgaon', 'Surguja'],
  'Delhi': ['Central Delhi', 'East Delhi', 'New Delhi', 'North Delhi', 'North East Delhi', 'North West Delhi', 'Shahdara', 'South Delhi', 'South East Delhi', 'South West Delhi', 'West Delhi'],
  'Goa': ['North Goa', 'South Goa', 'Panaji', 'Margao'],
  'Gujarat': ['Ahmedabad', 'Amreli', 'Anand', 'Bharuch', 'Bhavnagar', 'Gandhinagar', 'Jamnagar', 'Junagadh', 'Kutch', 'Mehsana', 'Navsari', 'Rajkot', 'Surat', 'Vadodara', 'Valsad'],
  'Haryana': ['Ambala', 'Bhiwani', 'Faridabad', 'Gurugram', 'Hisar', 'Jhajjar', 'Jind', 'Karnal', 'Kurukshetra', 'Panipat', 'Panchkula', 'Rewari', 'Rohtak', 'Sirsa', 'Sonipat', 'Yamunanagar'],
  'Himachal Pradesh': ['Bilaspur', 'Chamba', 'Hamirpur', 'Kangra', 'Kullu', 'Mandi', 'Shimla', 'Sirmaur', 'Solan', 'Una'],
  'Jammu and Kashmir': ['Anantnag', 'Baramulla', 'Budgam', 'Jammu', 'Kathua', 'Pulwama', 'Rajouri', 'Samba', 'Srinagar', 'Udhampur'],
  'Jharkhand': ['Bokaro', 'Deoghar', 'Dhanbad', 'East Singhbhum', 'Giridih', 'Hazaribagh', 'Jamshedpur', 'Ranchi', 'West Singhbhum'],
  'Karnataka': ['Bagalkot', 'Ballari', 'Belagavi', 'Bengaluru Rural', 'Bengaluru Urban', 'Bidar', 'Dakshina Kannada', 'Davanagere', 'Dharwad', 'Kalaburagi', 'Mandya', 'Mysuru', 'Shivamogga', 'Tumakuru', 'Udupi'],
  'Kerala': ['Alappuzha', 'Ernakulam', 'Idukki', 'Kannur', 'Kasaragod', 'Kollam', 'Kottayam', 'Kozhikode', 'Malappuram', 'Palakkad', 'Pathanamthitta', 'Thiruvananthapuram', 'Thrissur', 'Wayanad'],
  'Madhya Pradesh': ['Bhopal', 'Chhindwara', 'Dewas', 'Gwalior', 'Indore', 'Jabalpur', 'Khandwa', 'Rewa', 'Sagar', 'Satna', 'Ujjain', 'Vidisha'],
  'Maharashtra': ['Ahmednagar', 'Akola', 'Amravati', 'Aurangabad', 'Chhatrapati Sambhajinagar', 'Jalgaon', 'Kolhapur', 'Latur', 'Mumbai City', 'Mumbai Suburban', 'Nagpur', 'Nanded', 'Nashik', 'Navi Mumbai', 'Palghar', 'Pune', 'Raigad', 'Sangli', 'Satara', 'Solapur', 'Thane'],
  'Manipur': ['Bishnupur', 'Churachandpur', 'Imphal East', 'Imphal West', 'Thoubal'],
  'Meghalaya': ['East Khasi Hills', 'Ri-Bhoi', 'Shillong', 'West Garo Hills'],
  'Mizoram': ['Aizawl', 'Champhai', 'Lunglei'],
  'Nagaland': ['Dimapur', 'Kohima', 'Mokokchung'],
  'Odisha': ['Balasore', 'Bhadrak', 'Bhubaneswar', 'Cuttack', 'Ganjam', 'Khordha', 'Mayurbhanj', 'Puri', 'Rourkela', 'Sambalpur', 'Sundargarh'],
  'Punjab': ['Amritsar', 'Bathinda', 'Faridkot', 'Ferozepur', 'Gurdaspur', 'Hoshiarpur', 'Jalandhar', 'Kapurthala', 'Ludhiana', 'Moga', 'Mohali', 'Muktsar', 'Pathankot', 'Patiala', 'Sangrur'],
  'Rajasthan': ['Ajmer', 'Alwar', 'Banswara', 'Barmer', 'Bharatpur', 'Bhilwara', 'Bikaner', 'Bundi', 'Chittorgarh', 'Churu', 'Jaipur', 'Jaisalmer', 'Jodhpur', 'Kota', 'Nagaur', 'Pali', 'Sikar', 'Sri Ganganagar', 'Udaipur'],
  'Sikkim': ['East Sikkim', 'Gangtok', 'South Sikkim', 'West Sikkim'],
  'Tamil Nadu': ['Chennai', 'Coimbatore', 'Cuddalore', 'Dindigul', 'Erode', 'Kanchipuram', 'Kanyakumari', 'Madurai', 'Salem', 'Thanjavur', 'Tiruchirappalli', 'Tirunelveli', 'Tiruppur', 'Vellore'],
  'Telangana': ['Adilabad', 'Hyderabad', 'Karimnagar', 'Khammam', 'Mahabubnagar', 'Medchal', 'Nalgonda', 'Nizamabad', 'Rangareddy', 'Sangareddy', 'Warangal'],
  'Tripura': ['Agartala', 'Dhalai', 'Gomati', 'West Tripura'],
  'Uttar Pradesh': ['Agra', 'Aligarh', 'Amethi', 'Ayodhya', 'Azamgarh', 'Bareilly', 'Basti', 'Bijnor', 'Bulandshahr', 'Deoria', 'Etawah', 'Farrukhabad', 'Firozabad', 'Gautam Buddha Nagar', 'Ghaziabad', 'Gorakhpur', 'Greater Noida', 'Hardoi', 'Jaunpur', 'Jhansi', 'Kanpur Nagar', 'Lucknow', 'Mathura', 'Meerut', 'Mirzapur', 'Moradabad', 'Muzaffarnagar', 'Noida', 'Prayagraj', 'Rae Bareli', 'Saharanpur', 'Shahjahanpur', 'Sitapur', 'Sultanpur', 'Unnao', 'Varanasi'],
  'Uttarakhand': ['Almora', 'Dehradun', 'Haridwar', 'Nainital', 'Pauri Garhwal', 'Rudrapur', 'Udham Singh Nagar', 'Uttarkashi'],
  'West Bengal': ['Asansol', 'Bankura', 'Bardhaman', 'Darjeeling', 'Hooghly', 'Howrah', 'Jalpaiguri', 'Kolkata', 'Malda', 'Murshidabad', 'Nadia', 'North 24 Parganas', 'Siliguri', 'South 24 Parganas'],
  'Chandigarh': ['Chandigarh'],
  'Puducherry': ['Karaikal', 'Puducherry']
};

export const INDIA_STATE_NAMES = Object.keys(INDIA_STATES_DISTRICTS).sort();
