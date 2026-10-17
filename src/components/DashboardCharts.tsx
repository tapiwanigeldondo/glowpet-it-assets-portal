import React, { useMemo } from 'react';
import { 
  PieChart, 
  Pie, 
  Cell, 
  BarChart, 
  Bar, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  ResponsiveContainer,
  Legend
} from 'recharts';
import { Asset } from '../types';
import { CATEGORIES, CATEGORY_COLORS, CATEGORY_MAP } from '../constants';

interface DashboardChartsProps {
  assets: Asset[];
}

const DashboardCharts: React.FC<DashboardChartsProps> = ({ assets }) => {
  const categoryData = useMemo(() => {
    const counts: Record<string, number> = {};
    assets.forEach(a => {
      if (a.category && (CATEGORIES as readonly string[]).includes(a.category)) {
        counts[a.category] = (counts[a.category] || 0) + 1;
      }
    });
    return Object.entries(counts)
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count);
  }, [assets]);

  const typeData = useMemo(() => {
    const counts: Record<string, number> = {};
    assets.forEach(a => {
      const type = a.deviceType || 'Unknown';
      counts[type] = (counts[type] || 0) + 1;
    });
    return Object.entries(counts)
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 8);
  }, [assets]);

  const consumablesData = useMemo(() => {
    return assets
      .filter(a => a.category === 'Consumables')
      .map(a => ({
        name: a.deviceType + (a.model ? ` (${a.model})` : ''),
        quantity: a.quantity || 0
      }))
      .sort((a, b) => a.quantity - b.quantity);
  }, [assets]);

  const COLORS = [
    '#3B82F6', '#EF4444', '#10B981', '#F59E0B', '#8B5CF6', '#EC4899', '#06B6D4'
  ];

  // Responsive radii for PieChart
  const [pieRadii, setPieRadii] = React.useState({ inner: 60, outer: 90 });

  React.useEffect(() => {
    const handleResize = () => {
      if (window.innerWidth < 640) {
        setPieRadii({ inner: 40, outer: 65 });
      } else {
        setPieRadii({ inner: 60, outer: 90 });
      }
    };
    handleResize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const getCategoryColor = (deviceType: string) => {
    for (const [category, types] of Object.entries(CATEGORY_MAP)) {
      if ((types as string[]).includes(deviceType)) {
        return CATEGORY_COLORS[category] || '#3B82F6';
      }
    }
    return '#3B82F6';
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      {/* Category Distribution */}
      <div className="card h-[400px] flex flex-col">
        <h3 className="text-sm font-bold text-gray-900 mb-6 uppercase tracking-wider">Assets by Category</h3>
        <div className="flex-1 min-h-0">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={categoryData}
                cx="50%"
                cy="45%"
                innerRadius={pieRadii.inner}
                outerRadius={pieRadii.outer}
                paddingAngle={5}
                dataKey="count"
                nameKey="name"
                stroke="none"
              >
                {categoryData.map((entry, index) => (
                  <Cell 
                    key={`cell-${index}`} 
                    fill={CATEGORY_COLORS[entry.name] || COLORS[index % COLORS.length]} 
                  />
                ))}
              </Pie>
              <Tooltip 
                contentStyle={{ 
                  backgroundColor: '#FFFFFF', 
                  border: '1px solid #E5E7EB', 
                  borderRadius: '8px',
                  boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.1)'
                }}
                itemStyle={{ color: '#111827', fontSize: '12px', fontWeight: 'bold' }}
              />
              <Legend 
                verticalAlign="bottom" 
                height={36} 
                iconType="circle"
                formatter={(value) => <span className="text-[10px] font-medium text-gray-600">{value}</span>}
              />
            </PieChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Type Distribution */}
      <div className="card h-[400px] flex flex-col">
        <h3 className="text-sm font-bold text-gray-900 mb-6 uppercase tracking-wider">Top Asset Types</h3>
        <div className="flex-1 min-h-0">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={typeData} layout="vertical" margin={{ left: 20, right: 30 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#F3F4F6" horizontal={false} />
              <XAxis type="number" stroke="#9CA3AF" fontSize={11} tickLine={false} axisLine={false} />
              <YAxis 
                dataKey="name" 
                type="category" 
                stroke="#4B5563" 
                fontSize={10} 
                tickLine={false} 
                axisLine={false} 
                width={120}
              />
              <Tooltip 
                cursor={{ fill: '#F9FAFB' }}
                contentStyle={{ 
                  backgroundColor: '#FFFFFF', 
                  border: '1px solid #E5E7EB', 
                  borderRadius: '8px',
                  boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.1)'
                }}
                itemStyle={{ color: '#111827', fontSize: '12px', fontWeight: 'bold' }}
              />
              <Bar dataKey="count" radius={[0, 4, 4, 0]} barSize={15}>
                {typeData.map((entry, index) => (
                  <Cell key={`cell-${index}`} fill={getCategoryColor(entry.name)} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Consumables Stock Levels */}
      {consumablesData.length > 0 && (
        <div className="card h-[400px] flex flex-col lg:col-span-2">
          <h3 className="text-sm font-bold text-gray-900 mb-6 uppercase tracking-wider">Consumables Stock Levels</h3>
          <div className="flex-1 min-h-0">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={consumablesData} margin={{ top: 10, right: 30, left: 20, bottom: 40 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#F3F4F6" vertical={false} />
                <XAxis 
                  dataKey="name" 
                  stroke="#9CA3AF" 
                  fontSize={10} 
                  tickLine={false} 
                  axisLine={false}
                  angle={-45}
                  textAnchor="end"
                  interval={0}
                  height={60}
                />
                <YAxis stroke="#9CA3AF" fontSize={11} tickLine={false} axisLine={false} />
                <Tooltip 
                  cursor={{ fill: '#F9FAFB' }}
                  contentStyle={{ 
                    backgroundColor: '#FFFFFF', 
                    border: '1px solid #E5E7EB', 
                    borderRadius: '8px',
                    boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.1)'
                  }}
                  itemStyle={{ color: '#111827', fontSize: '12px', fontWeight: 'bold' }}
                />
                <Bar dataKey="quantity" radius={[4, 4, 0, 0]} fill="#10B981" barSize={30}>
                  {consumablesData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={entry.quantity < 5 ? '#EF4444' : '#10B981'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}
    </div>
  );
};

export default DashboardCharts;
