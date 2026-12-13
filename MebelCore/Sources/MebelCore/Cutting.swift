import Foundation

/// Деталь, положенная на лист. x идёт вдоль длины листа (и текстуры), y вдоль ширины.
public struct Placement: Codable, Hashable, Sendable {
    public var partID: UUID
    public var name: String
    public var x: Double
    public var y: Double
    /// Размер на листе по x.
    public var sizeX: Double
    /// Размер на листе по y.
    public var sizeY: Double
    /// Деталь повёрнута на 90°: её длина идёт поперёк листа.
    public var rotated: Bool
}

public struct SheetLayout: Codable, Hashable, Sendable {
    public var materialID: UUID
    public var sheetLength: Double
    public var sheetWidth: Double
    public var placements: [Placement]

    public var usedArea: Double { placements.reduce(0) { $0 + $1.sizeX * $1.sizeY } }
    public var sheetArea: Double { sheetLength * sheetWidth }
    /// Доля отхода листа, от 0 до 1.
    public var waste: Double { sheetArea > 0 ? 1 - usedArea / sheetArea : 0 }
}

public struct CuttingResult: Sendable {
    public var sheets: [SheetLayout]
    /// Детали, которые не помещаются на лист своего материала.
    public var unplaced: [Part]
    /// Детали, у которых материал не найден в заказе.
    public var missingMaterial: [Part]

    public func sheets(for materialID: UUID) -> [SheetLayout] {
        sheets.filter { $0.materialID == materialID }
    }
}

/// Гильотинный раскрой: детали от крупных к мелким, лучший по короткой стороне свободный участок.
public enum CuttingOptimizer {
    struct FreeRect {
        var x, y, w, h: Double
    }

    struct Piece {
        var part: Part
        var length: Double
        var width: Double
    }

    public static func optimize(parts: [Part], materials: [Material], settings: CuttingSettings) -> CuttingResult {
        var sheets: [SheetLayout] = []
        var unplaced: [Part] = []
        var missing: [Part] = []

        let byMaterial = Dictionary(grouping: parts, by: \.materialID)
        // Порядок материалов как в заказе, чтобы результат был стабильным.
        for material in materials {
            guard let group = byMaterial[material.id] else { continue }
            let result = layout(parts: group, material: material, settings: settings)
            sheets += result.sheets
            unplaced += result.unplaced
        }
        let known = Set(materials.map(\.id))
        missing = parts.filter { !known.contains($0.materialID) }
        return CuttingResult(sheets: sheets, unplaced: unplaced, missingMaterial: missing)
    }

    static func layout(parts: [Part], material: Material, settings: CuttingSettings)
        -> (sheets: [SheetLayout], unplaced: [Part]) {
        let kerf = settings.kerf
        let usableX = material.sheetLength - 2 * settings.trim
        let usableY = material.sheetWidth - 2 * settings.trim

        var pieces: [Piece] = []
        for part in parts where part.quantity > 0 && part.length > 0 && part.width > 0 {
            for _ in 0..<part.quantity {
                pieces.append(Piece(part: part, length: part.length, width: part.width))
            }
        }
        pieces.sort {
            let a0 = $0.length * $0.width, a1 = $1.length * $1.width
            if a0 != a1 { return a0 > a1 }
            return max($0.length, $0.width) > max($1.length, $1.width)
        }

        var free: [[FreeRect]] = []
        var layouts: [SheetLayout] = []
        var unplacedIDs: [UUID: Part] = [:]

        func orientations(_ p: Piece) -> [(Double, Double, Bool)] {
            var o = [(p.length, p.width, false)]
            if !material.hasGrain && p.length != p.width { o.append((p.width, p.length, true)) }
            return o
        }

        func fitsEmpty(_ p: Piece) -> Bool {
            orientations(p).contains { $0.0 <= usableX && $0.1 <= usableY }
        }

        for piece in pieces {
            guard fitsEmpty(piece) else {
                unplacedIDs[piece.part.id] = piece.part
                continue
            }
            var best: (sheet: Int, rect: Int, sx: Double, sy: Double, rotated: Bool, score: Double)?
            for (s, rects) in free.enumerated() {
                for (r, fr) in rects.enumerated() {
                    for (sx, sy, rot) in orientations(piece) where sx <= fr.w && sy <= fr.h {
                        let score = min(fr.w - sx, fr.h - sy)
                        if best == nil || score < best!.score {
                            best = (s, r, sx, sy, rot, score)
                        }
                    }
                }
            }
            if best == nil {
                free.append([FreeRect(x: settings.trim, y: settings.trim, w: usableX, h: usableY)])
                layouts.append(SheetLayout(materialID: material.id, sheetLength: material.sheetLength,
                                           sheetWidth: material.sheetWidth, placements: []))
                let s = free.count - 1
                let o = orientations(piece).first { $0.0 <= usableX && $0.1 <= usableY }!
                best = (s, 0, o.0, o.1, o.2, 0)
            }
            let b = best!
            let fr = free[b.sheet].remove(at: b.rect)
            layouts[b.sheet].placements.append(Placement(partID: piece.part.id, name: piece.part.name,
                                                         x: fr.x, y: fr.y, sizeX: b.sx, sizeY: b.sy,
                                                         rotated: b.rotated))
            free[b.sheet] += split(fr, sx: b.sx, sy: b.sy, kerf: kerf)
        }

        let unplaced = parts.filter { unplacedIDs[$0.id] != nil }
        return (layouts, unplaced)
    }

    /// Делит свободный участок после детали: остаток вдоль меньшей стороны режется первым.
    static func split(_ fr: FreeRect, sx: Double, sy: Double, kerf: Double) -> [FreeRect] {
        let restX = fr.w - sx - kerf
        let restY = fr.h - sy - kerf
        var out: [FreeRect] = []
        if fr.w - sx < fr.h - sy {
            // Горизонтальный рез: справа полоса высотой детали, снизу весь остаток.
            if restX > 0 { out.append(FreeRect(x: fr.x + sx + kerf, y: fr.y, w: restX, h: sy)) }
            if restY > 0 { out.append(FreeRect(x: fr.x, y: fr.y + sy + kerf, w: fr.w, h: restY)) }
        } else {
            // Вертикальный рез: справа весь остаток, снизу полоса шириной детали.
            if restX > 0 { out.append(FreeRect(x: fr.x + sx + kerf, y: fr.y, w: restX, h: fr.h)) }
            if restY > 0 { out.append(FreeRect(x: fr.x, y: fr.y + sy + kerf, w: sx, h: restY)) }
        }
        return out
    }
}
