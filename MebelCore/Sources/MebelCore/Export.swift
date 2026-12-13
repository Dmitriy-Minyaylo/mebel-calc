import Foundation

/// Выгрузка списка деталей в CSV (разделитель «;», как в русском Excel).
/// Формат для Базиса будет уточнён по образцу файла из производства.
public enum PartsCSVExporter {
    public static func csv(order: Order) -> String {
        var lines = ["Изделие и деталь;Материал;Толщина;Длина;Ширина;Кол-во;Текстура;Кромка Д1;Кромка Д2;Кромка Ш1;Кромка Ш2"]
        for part in order.allParts {
            let m = order.material(part.materialID)
            func band(_ id: UUID?) -> String { id.flatMap { order.edgeBand($0)?.name } ?? "" }
            let row: [String] = [
                part.name,
                m?.name ?? "?",
                m.map { format($0.thickness) } ?? "",
                format(part.length),
                format(part.width),
                String(part.quantity),
                (m?.hasGrain ?? false) ? "да" : "нет",
                band(part.edges.length1), band(part.edges.length2),
                band(part.edges.width1), band(part.edges.width2)
            ]
            lines.append(row.map(escape).joined(separator: ";"))
        }
        return lines.joined(separator: "\r\n") + "\r\n"
    }

    static func format(_ v: Double) -> String {
        v == v.rounded() ? String(Int(v)) : String(format: "%.1f", v)
    }

    static func escape(_ s: String) -> String {
        if s.contains(";") || s.contains("\"") || s.contains("\n") {
            return "\"" + s.replacingOccurrences(of: "\"", with: "\"\"") + "\""
        }
        return s
    }
}
