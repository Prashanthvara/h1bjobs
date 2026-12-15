/** [background, text] */
const COLORS: Record<string, [string, string]> = {
	"clinical care": ["#E8E5F5", "#5B21B6"],
	"clinical operations": ["#D4E9E6", "#115E59"],
	"research": ["#D9D9EF", "#4338CA"],
	"operations": ["#D8D8DD", "#4B5563"],
	"operations & administration": ["#D8D8DD", "#4B5563"],
	"facilities": ["#F5EED9", "#92400E"],
	"education": ["#D9E1F5", "#1D4ED8"],
	"finance": ["#D9EDE0", "#166534"],
	"information technology": ["#D9E3F5", "#1D4ED8"],
	"engineering": ["#F5F0D4", "#A16207"],
	"engineering & technology": ["#F5F0D4", "#A16207"],
	"data": ["#F5D9E8", "#9D174D"],
	"data & analytics": ["#F5D9E8", "#9D174D"],
	"supply chain": ["#F0F5D4", "#65A30D"],
	"supply chain & procurement": ["#F0F5D4", "#65A30D"],
	"student services": ["#E2E5F5", "#1E40AF"],
	"communications": ["#F5D9E5", "#BE185D"],
	"communications & marketing": ["#F5D9E5", "#BE185D"],
	"human resources": ["#F5E9D4", "#C2410C"],
	"legal": ["#C8CDF5", "#1E3A8A"],
	"legal & compliance": ["#C8CDF5", "#1E3A8A"],
	"advancement": ["#F5EFD4", "#A16207"],
	"advancement & development": ["#F5EFD4", "#A16207"],
};

export function departmentStyle(department: string) {
	const [backgroundColor, color] = COLORS[department.toLowerCase().trim()] ?? ["#EAEAEC", "#6B7280"];
	return { backgroundColor, color };
}
