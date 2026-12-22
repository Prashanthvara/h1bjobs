/** [background, text] */
export const COLORS: Record<string, [string, string]> = {
	"clinical care": ["#E8E5F5", "#5B21B6"],
	"clinical operations": ["#D4E9E6", "#115E59"],
	"research": ["#D9D9EF", "#4338CA"],
	"operations": ["#D8D8DD", "#4B5563"],
	"operations & administration": ["#D8D8DD", "#4B5563"],
	"facilities": ["#F5EED9", "#92400E"],
	"education": ["#D9E1F5", "#1D4ED8"],
	"finance": ["#D9EDE0", "#166534"],
	"information technology": ["#D5EAF2", "#155E75"],
	"engineering": ["#E6EDD0", "#3F6212"],
	"engineering & technology": ["#E6EDD0", "#3F6212"],
	"data": ["#F5D9E8", "#9D174D"],
	"data & analytics": ["#F5D9E8", "#9D174D"],
	"supply chain": ["#EDF2D0", "#4D5D0B"],
	"supply chain & procurement": ["#EDF2D0", "#4D5D0B"],
	"student services": ["#E2E5F5", "#1E40AF"],
	"communications": ["#F5D9E5", "#BE185D"],
	"communications & marketing": ["#F5D9E5", "#BE185D"],
	"human resources": ["#F5E9D4", "#9A3412"],
	"legal": ["#C8CDF5", "#1E3A8A"],
	"legal & compliance": ["#C8CDF5", "#1E3A8A"],
	"advancement": ["#F5EFD4", "#854D0E"],
	"advancement & development": ["#F5EFD4", "#854D0E"],
};

export function departmentStyle(department: string) {
	const [backgroundColor, color] = COLORS[department.toLowerCase().trim()] ?? ["#EAEAEC", "#4B5563"];
	return { backgroundColor, color };
}
