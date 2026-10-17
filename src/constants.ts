export const REGIONS = [
  'Head Office',
  'Harare East',
  'Harare West',
  'Midlands',
  'Matabeleland',
  'Masvingo',
  'Manicaland',
  'South East',
  'HOC',
  'Central Store Room',
  'Other'
] as const;

export type Region = typeof REGIONS[number];

export const DEPARTMENTS = [
  'Finance',
  'Cash Office',
  'Logistics',
  'IT',
  'Reception',
  'Operations',
  'SHE',
  'Marketing',
  'HR',
  'Audit'
] as const;

export type Department = typeof DEPARTMENTS[number];

export const CATEGORIES = [
  'Computing',
  'Printing',
  'Consumables',
  'Peripherals',
  'Storage Devices',
  'Power Devices',
  'Networking',
  'Other'
] as const;

export type AssetCategory = typeof CATEGORIES[number];

export const CATEGORY_MAP: Record<AssetCategory, string[]> = {
  'Computing': ['Computer', 'Cellphone', 'Camera'],
  'Printing': ['Printer'],
  'Consumables': ['Toner Cartridge'],
  'Peripherals': ['Mouse', 'Charger', 'Keyboard', 'Amplifyer', 'CCTV Equipment'],
  'Storage Devices': ['Harddrive'],
  'Power Devices': ['Powerbank'],
  'Networking': ['Router', 'Switch'],
  'Other': []
};

export const CATEGORY_COLORS: Record<string, string> = {
  'Computing': '#3B82F6', // Vibrant Blue
  'Printing': '#EF4444', // Vibrant Red
  'Consumables': '#10B981', // Vibrant Green
  'Peripherals': '#F59E0B', // Bright Amber
  'Storage Devices': '#8B5CF6', // Vivid Violet
  'Power Devices': '#EC4899', // Hot Pink
  'Networking': '#06B6D4', // Bright Cyan
  'Other': '#6B7280', // Slate Gray
};

export const ASSET_STATUSES = ['Working', 'Non-working'] as const;

export const SITES: Record<Region, string[]> = {
  'Head Office': [
    'Regional Office',
    'Harare Head Office',
    'Harare Marketing Office'
  ],
  'Harare East': [
    'Regional Office',
    'Central Storeroom',
    'CBD Centre, Harare',
    'Chans Centre, Harare',
    'Ebenezer, Harare'
  ],
  'Harare West': [
    'Regional Office',
    'Ethics Centre, Harare',
    'Exodus Centre, Harare',
    'Gateway Centre, Harare',
    'Retreat Centre, Harare'
  ],
  'Midlands': [
    'Regional Office',
    'Cathedral, Gweru',
    'North Gate, Gweru',
    'Great Dyke, Shurugwi',
    'Treasure, Zvishavane'
  ],
  'Matabeleland': [
    'Regional Office',
    'Expectations Centre, Bulawayo',
    'Passover Centre, Bulawayo',
    'Westend Centre, Bulawayo',
    'Westward Centre, Bulawayo',
    'Stopover Centre, Hwange',
    'Transit Centre, Gwanda',
    'Resort Centre, Victoria Falls'
  ],
  'Masvingo': [
    'Regional Office',
    'Traverse, Masvingo',
    'Drive Centre, Chiredzi'
  ],
  'Manicaland': [
    'Regional Office',
    'Link Centre, Murambinda',
    'Lowveld, Chipinge',
    'Motion Centre, Chipinge',
    'Glow Hauna Banana, Hauna',
    'Zupco Centre, Mutare'
  ],
  'South East': [
    'Regional Office'
  ],
  'HOC': [
    'Regional Office'
  ],
  'Central Store Room': [
    'Main Store'
  ],
  'Other': [
    'Regional Office',
    'Energy Centre, Gokwe',
    'Farmers Centre, Mvurwi',
    'North East, Bindura',
    'OMC1, Kariba',
    'OMC2, Kariba',
    'Fountain Centre, Hokonya'
  ]
};
